import {readAccount} from './eslabPackage.mjs';

function requireProof(ok) {
  if (!ok) throw Error('EXPORT_MINT_PROOF_HELD');
}

// No signing wallet, mint, transfer, or distribution-specific inputs.
async function readMint(b, registration, tx, mark) {
  const env = process.env;
  const {Contract, JsonRpcProvider, AbiCoder, keccak256, FetchRequest} = await import('ethers');
  requireProof(env.POLYGON_AMOY_RPC_URL && env.AJINE_AMOY_CUSTODY_ADDRESS &&
    b.contract_address.toLowerCase() === '0xa8d7598d2be127727f15667f4f5b4773ff1ec361' &&
    b.contract_address.toLowerCase() === env.AJINE_AMOY_NFT_CONTRACT?.toLowerCase());
  const endpoint = new FetchRequest(env.POLYGON_AMOY_RPC_URL);
  endpoint.timeout = 5000;
  const provider = new JsonRpcProvider(endpoint, 80002, {staticNetwork:true,batchMaxCount:1});
  try {
    const contract = new Contract(b.contract_address, [
      'function tokenIdForCopy(string,string) view returns (uint256)',
      'function copyKeyOfToken(uint256) view returns (bytes32)',
      'function ownerOf(uint256) view returns (address)',
      'function tokenURI(uint256) view returns (string)',
      'event BetaAlbumCopyMinted(bytes32 indexed copyKey,uint256 indexed tokenId,address indexed recipient)'
    ], provider);
    // Use individual read-only calls for endpoints that reject JSON-RPC batches.
    mark('chain');
    const chain = await provider.send('eth_chainId', []);
    requireProof(BigInt(chain) === 80002n);
    mark('receipt');
    const receipt = await provider.getTransactionReceipt(tx);
    requireProof(receipt?.status === 1 &&
      receipt.hash.toLowerCase() === tx && receipt.to?.toLowerCase() === b.contract_address.toLowerCase());
    mark('token_for_copy');
    const token = await contract.tokenIdForCopy(registration.album_id, b.copy_number);
    mark('copy_key');
    const key = await contract.copyKeyOfToken(b.token_id);
    mark('token_owner');
    const owner = await contract.ownerOf(b.token_id);
    mark('mint_event');
    const expected = keccak256(AbiCoder.defaultAbiCoder().encode(
      ['string','string'], [registration.album_id, b.copy_number]));
    const events = receipt.logs.filter(log => log.address.toLowerCase() === b.contract_address.toLowerCase())
      .map(log => contract.interface.parseLog(log)).filter(event => event?.name === 'BetaAlbumCopyMinted');
    requireProof(events.length === 1 && events[0].args.copyKey === expected && key === expected &&
      events[0].args.tokenId === token && token.toString() === b.token_id &&
      events[0].args.recipient.toLowerCase() === owner.toLowerCase() &&
      owner.toLowerCase() === env.AJINE_AMOY_CUSTODY_ADDRESS.toLowerCase());
    mark('token_uri');
    const uri = await contract.tokenURI(b.token_id);
    requireProof(uri);
    mark('confirmations');
    const [block, confirmations] = await Promise.all([
      provider.getBlock(receipt.blockNumber), receipt.confirmations()
    ]);
    requireProof(block?.hash === receipt.blockHash && confirmations >= 2 && block.timestamp > 0);
    return {owner, uri, confirmedAt:new Date(block.timestamp * 1000)};
  } finally {
    provider.destroy();
  }
}

// Called only during authenticated preparation, inside the existing holding-room transaction.
export async function reconcileMint(db, b, {read = readAccount, proof = readMint} = {}, mark=()=>{}) {
  mark('registration');
  const {rows} = await db.query(`SELECT id,registration_id,album_id,album_copy_number,registration_status,registration_date,purchase_transaction_id FROM public."Abum_Registration"
    WHERE registration_id=$1 AND album_copy_number=$2 AND registration_status='verified'
    FOR UPDATE`, [b.registration_id,b.copy_number]);
  requireProof(rows.length === 1 && b.network === 'polygon-amoy');
  const registration = rows[0];
  mark('account_mint');
  const account = await read(b, registration, false);
  const tx = account.mint_tx?.toLowerCase();
  requireProof(account.owner_record === String(b.record_id) && /^0x[a-f0-9]{64}$/.test(tx));
  mark('proof_setup');
  const mint = await proof(b, registration, tx, mark);
  mark('account_wallet');
  requireProof(mint.owner.toLowerCase() === account.mint_wallet?.toLowerCase());
  const evidence = {...registration, transaction_hash:tx, contract_address:b.contract_address.toLowerCase(),
    token_id:b.token_id, polygon_network:b.network, owner_wallet:mint.owner, metadata_url:mint.uri,
    mint_confirmation_date:mint.confirmedAt, mint_status:'minted'};
  return {evidence, persist:async () => {
    // A concurrent write or conflicting evidence must never be replaced.
    await db.query('LOCK TABLE public."NFT_Registry" IN SHARE ROW EXCLUSIVE MODE');
    const conflict = await db.query(`SELECT 1 FROM public."NFT_Registry"
      WHERE registration_id=$1 OR album_registration_link=$2 OR lower(transaction_hash)=$3
        OR (lower(contract_address)=$4 AND token_id=$5 AND polygon_network=$6)`,
      [b.registration_id,registration.id,tx,b.contract_address.toLowerCase(),b.token_id,b.network]);
    requireProof(!conflict.rows.length);
    await db.query(`INSERT INTO public."NFT_Registry"
      (registration_id,album_registration_link,transaction_hash,contract_address,token_id,
       polygon_network,owner_wallet,metadata_url,mint_confirmation_date,mint_status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'minted')`,
      [b.registration_id,registration.id,tx,b.contract_address.toLowerCase(),b.token_id,
        b.network,mint.owner,mint.uri,mint.confirmedAt]);
  }};
}
