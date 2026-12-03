// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// @notice Amoy-only account-level provenance. Does not move ERC721 custody.
contract BetaOwnershipTransferRegistry is Ownable {
    IERC721 public immutable nft;
    address public immutable custody;
    mapping(bytes32 => bool) public recorded;
    mapping(uint256 => bytes32) public latestCommitment;
    event OwnershipRecorded(uint256 indexed tokenId, bytes32 indexed transferRef, bytes32 previousCommitment, bytes32 newCommitment);
    constructor(address initialOwner, address nftAddress, address custodyAddress) Ownable(initialOwner) {
        require(block.chainid == 80002, "Amoy only");
        require(nftAddress.code.length > 0 && custodyAddress != address(0), "invalid configuration");
        nft = IERC721(nftAddress);
        custody = custodyAddress;
    }
    function recordTransfer(uint256 tokenId, bytes32 transferRef, bytes32 previousCommitment, bytes32 newCommitment) external onlyOwner {
        require(block.chainid == 80002, "Amoy only");
        require(nft.ownerOf(tokenId) == custody, "not in custody");
        require(transferRef != bytes32(0) && !recorded[transferRef], "invalid or duplicate reference");
        require(latestCommitment[tokenId] == previousCommitment, "stale transfer");
        require(newCommitment != bytes32(0) && newCommitment != previousCommitment, "invalid commitment");
        recorded[transferRef] = true;
        latestCommitment[tokenId] = newCommitment;
        emit OwnershipRecorded(tokenId, transferRef, previousCommitment, newCommitment);
    }
}
