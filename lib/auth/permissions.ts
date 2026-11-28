import 'server-only'
import type {AccessContext,CollectionAccessLevel} from './types'
import type {CatalogData} from '@/lib/catalog-types'
import type {Collection,EventRecord} from '@/lib/types'
// Community has one equal user type. Cloud replaces this adapter in its private build.
export function listAccessibleCollectionIds(_ctx:AccessContext):string[]|'all'{return 'all'}
export function assertCollectionAccess(_ctx:AccessContext,_id:string,_level:CollectionAccessLevel='view'){}
export async function getAssetAccessLevel(_ctx:AccessContext,_id:string):Promise<CollectionAccessLevel>{return 'download'}
export async function assertAssetAccess(_ctx:AccessContext,_id:string,_level:CollectionAccessLevel='view'){}
export async function listAccessibleAssetIds(_ctx:AccessContext):Promise<string[]|null>{return null}
export async function listAccessibleEventIds(_ctx:AccessContext):Promise<string[]|null>{return null}
export function filterCatalogForUser(catalog:CatalogData,_ctx:AccessContext){return catalog}
export function filterEventsByIds(events:EventRecord[],ids:string[]|null){return ids===null?events:events.filter(e=>ids.includes(e.id))}
export function filterCollectionsByIds(collections:Collection[],ids:string[]|'all'){return ids==='all'?collections:collections.filter(c=>ids.includes(c.id))}
