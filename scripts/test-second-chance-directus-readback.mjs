// Live, read-only Second Chance Directus -> Generator Board verification.
// Does not modify Directus, eligibility, cards, or global inventory.
import {connectSecondChanceDirectusBoard} from '../server/secondChanceDirectusConnection.mjs';

const board = await connectSecondChanceDirectusBoard();
const c = board.configuration;
if (c.enabled !== false || c.distributionPercentage !== 0 ||
    c.inventorySource !== 'global_macro_universe' ||
    c.maximumExtraCardsPerAlbum !== 1 ||
    board.executionEnabled !== false || board.assigned !== false ||
    board.inventoryChanged !== false) {
  throw Error('SECOND_CHANCE_PREFLIGHT_NOT_SAFE');
}
console.log(JSON.stringify({
  status:'PASS',
  directusRead:true,
  boardStatus:board.status,
  enabled:c.enabled,
  distributionPercentage:c.distributionPercentage,
  inventorySource:c.inventorySource,
  maximumExtraCardsPerAlbum:c.maximumExtraCardsPerAlbum,
  totalDistributed:c.totalDistributed,
  liveDistributionChanged:false,
}));
