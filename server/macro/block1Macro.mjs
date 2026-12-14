import {createCollection1MacroGenerator} from './block1Collection1Generator.mjs';
import {createBlock1Collection1Source} from './block1Collection1Source.mjs';

/**
 * Block 1 Macro composition root.
 * Connects only to Collection 1's existing serial-range metadata.
 * It does not connect to Edition, Common dilution, Second Chance, Journal,
 * NFT, Gathering Board, or Cereal.
 */
export function createBlock1Macro({readCollection1Ranges}={}){
 const read=readCollection1Ranges??createBlock1Collection1Source();
 return createCollection1MacroGenerator({readCollection1Ranges:read});
}
