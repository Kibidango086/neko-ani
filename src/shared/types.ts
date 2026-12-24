/** 全站共享的领域类型（前端、Serverless 函数、UserScript 共用）。 */

/* -------------------------------------------------------------------------- */
/* Bangumi                                                                    */
/* -------------------------------------------------------------------------- */

export interface BangumiImages {
  small?: string;
  grid?: string;
  large?: string;
  medium?: string;
  common?: string;
}

export interface BangumiRating {
  rank?: number;
  total?: number;
  score?: number;
  count?: Record<string, number>;
}

export interface BangumiTag {
  name: string;
  count: number;
  total_count?: number;
}

export interface BangumiInfoboxItem {
  key: string;
  value: string | Array<{ k?: string; v?: string }>;
}

export interface BangumiSubject {
  id: number;
  type?: number;
  name: string;
  name_cn?: string;
  summary?: string;
  date?: string;
  air_date?: string;
  air_weekday?: number;
  platform?: string;
  eps?: number;
  total_episodes?: number;
  volumes?: number;
  images?: BangumiImages;
  image?: string;
  rating?: BangumiRating;
  collection?: Record<string, number>;
  tags?: BangumiTag[];
  infobox?: BangumiInfoboxItem[];
  meta_tags?: string[];
  nsfw?: boolean;
  /** SlimSubject 中直接给出的评分/排名（收藏列表接口） */
  score?: number;
  rank?: number;
  collection_total?: number;
  short_summary?: string;
}

export interface BangumiCalendarDay {
  weekday: { id: number; en: string; cn: string; ja: string };
  items: BangumiSubject[];
}

export interface BangumiEpisode {
  id: number;
  type: number;
  name: string;
  name_cn: string;
  sort: number;
  ep?: number;
  airdate?: string;
  duration?: string;
  desc?: string;
}

export interface BangumiPaged<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface BangumiSearchResponse {
  data: BangumiSubject[];
  total: number;
  limit?: number;
  offset?: number;
}

export interface BangumiUser {
  id: number;
  username: string;
  nickname: string;
  avatar?: {
    large?: string;
    medium?: string;
    small?: string;
  };
  sign?: string;
}

export type CollectionType = 1 | 2 | 3 | 4 | 5;

export const COLLECTION_TYPE_LABELS: Record<CollectionType, string> = {
  1: '想看',
  2: '看过',
  3: '在看',
  4: '搁置',
  5: '抛弃',
};

export interface BangumiEpisodeCollection {
  episode: BangumiEpisode;
  type: number;
  updated_at?: number;
}

export interface BangumiCollection {
  subject_id: number;
  subject_type?: number;
  rate?: number;
  type: CollectionType;
  ep_status: number;
  vol_status?: number;
  updated_at?: string;
  private?: boolean;
  comment?: string;
  tags?: string[];
  subject?: BangumiSubject;
}

/* -------------------------------------------------------------------------- */
/* 片源配置（兼容 Animeko 订阅导出的 exportedMediaSourceDataList）              */
/* -------------------------------------------------------------------------- */

export interface VideoHeadersConfig {
  referer?: string;
  userAgent?: string;
}

export interface MatchVideoConfig {
  enableNestedUrl?: boolean;
  matchNestedUrl?: string;
  matchVideoUrl?: string;
  cookies?: string;
  addHeadersToVideo?: VideoHeadersConfig;
  /** 扫描 DOM 中的 <video>/<source> 地址 */
  scanDomMediaUrls?: boolean;
  /** 扫描内联脚本中的地址 */
  scanInlineScriptUrls?: boolean;
  /** 强制使用浏览器渲染 */
  useBrowserRender?: boolean;
  /** 浏览器渲染优先 */
  forceBrowserFirst?: boolean;
  waitForSelector?: string;
  waitMs?: number;
  timeout?: number;
  captureNetworkPattern?: string;
  /** 在浏览器上下文中执行的 JS 片段 */
  extractFunction?: string;
}

export interface AutoMatchConfig {
  enabled?: boolean;
  searchUseOnlyFirstWord?: boolean;
  searchRemoveSpecial?: boolean;
  searchUseSubjectNamesCount?: number;
  preferShorterName?: boolean;
  filterByEpisodeSort?: boolean;
  [key: string]: unknown;
}

export interface JsonApiRequestConfig {
  url?: string;
  method?: 'GET' | 'POST' | string;
  headers?: string;
  body?: string;
}

export interface JsonApiSearchStage {
  request?: JsonApiRequestConfig;
  pageSize?: number;
  selectItems?: string;
  selectName?: string;
  selectId?: string;
  selectAliases?: string;
  subjectUrlTemplate?: string;
}

export interface JsonApiEpisodeFields {
  selectEpisodes?: string;
  selectName?: string;
  selectId?: string;
  selectSort?: string;
  selectType?: string;
  typeMapping?: string;
  matchEpisodeSortFromName?: string;
  nameTemplate?: string;
  episodeUrlTemplate?: string;
  selectVideoUrl?: string;
}

export interface JsonApiSubjectStage {
  request?: JsonApiRequestConfig;
  episodes?: JsonApiEpisodeFields;
  channelFormatId?: string;
  channelFormatGrouped?: {
    selectChannels?: string;
    selectChannelName?: string;
  };
  channelFormatDeclared?: unknown;
}

export interface JsonApiPlayStage {
  request?: JsonApiRequestConfig;
  selectCandidates?: string;
  selectCandidateChannel?: string;
  selectVideoUrl?: string;
  fallbackToFirstCandidate?: boolean;
  referer?: string;
  videoHeaders?: string;
}

export interface KazumiRule {
  name: string;
  version?: string;
  baseURL?: string;
  searchURL?: string;
  searchList?: string;
  searchName?: string;
  searchResult?: string;
  chapterRoads?: string;
  chapterResult?: string;
  referer?: string;
  userAgent?: string;
  usePost?: boolean;
  [key: string]: unknown;
}

export interface SearchConfig {
  /** web-selector 搜索地址模板；json-api 数据源可能为空 */
  searchUrl: string;
  /* kazumi 数据源字段 */
  kazumi?: KazumiRule;
  /* json-api 数据源字段 */
  baseUrl?: string;
  headers?: string;
  search?: JsonApiSearchStage;
  subject?: JsonApiSubjectStage;
  play?: JsonApiPlayStage;
  /** 页面相对地址解析基准；为空时从 searchUrl 推导 */
  rawBaseUrl?: string;
  searchUseOnlyFirstWord?: boolean;
  searchRemoveSpecial?: boolean;
  autoMatch?: AutoMatchConfig;
  subjectFormatId?: string;
  selectorSubjectFormatA?: {
    selectLists?: string;
    linkTemplate?: string;
    preferShorterName?: boolean;
  };
  selectorSubjectFormatIndexed?: {
    selectNames?: string;
    selectLinks?: string;
    linkTemplate?: string;
    preferShorterName?: boolean;
  };
  selectorSubjectFormatJsonPathIndexed?: {
    selectLinks?: string;
    selectNames?: string;
    linkTemplate?: string;
    preferShorterName?: boolean;
  };
  channelFormatId?: string;
  selectorChannelFormatFlattened?: {
    selectChannelNames?: string;
    matchChannelName?: string;
    selectEpisodeLists?: string;
    selectEpisodesFromList?: string;
    selectEpisodeLinksFromList?: string;
    matchEpisodeSortFromName?: string;
  };
  selectorChannelFormatNoChannel?: {
    selectEpisodes?: string;
    selectEpisodeLinks?: string;
    matchEpisodeSortFromName?: string;
  };
  userAgent?: string;
  requestInterval?: number;
  matchVideo?: MatchVideoConfig;
  [key: string]: unknown;
}

export interface MediaSourceArg {
  name: string;
  description?: string;
  iconUrl?: string;
  searchConfig: SearchConfig;
  tier?: number;
  channelTiers?: Record<string, number>;
}

export interface MediaSource {
  /** 订阅中的稳定 ID（可选） */
  id?: string;
  factoryId: string;
  version: number;
  arguments: MediaSourceArg;
  tags?: string[];
}

export interface SourceSubscription {
  exportedMediaSourceDataList?: {
    mediaSources?: MediaSource[];
  };
}

export interface VideoSourceResult {
  sourceName: string;
  sourceTier: number;
  title: string;
  url: string;
}

export interface VideoEpisode {
  title: string;
  url: string;
  sort?: string;
  /** 线路名（index-grouped / json-api grouped） */
  channel?: string;
  /** json-api：剧集 id / 条目 id / 列表自带视频地址 */
  id?: string;
  subjectId?: string;
  videoUrl?: string;
}

/* -------------------------------------------------------------------------- */
/* UserScript Bridge                                                          */
/* -------------------------------------------------------------------------- */

export type BridgeResponseType = 'text' | 'arraybuffer';

export interface BridgeFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  responseType?: BridgeResponseType;
  timeout?: number;
}

export interface BridgeResponse {
  status: number;
  data: string | ArrayBuffer;
  headers: string;
  finalUrl: string;
}

export interface NekoBridge {
  version: string;
  fetch(url: string, options?: BridgeFetchOptions): Promise<BridgeResponse>;
}

/* -------------------------------------------------------------------------- */
/* 后端接口                                                                    */
/* -------------------------------------------------------------------------- */

export interface ExtractVideoRequest {
  episodeUrl: string;
  matchVideo: MatchVideoConfig;
  /** 数据源配置的 User-Agent */
  userAgent?: string;
  /** 可选的 Browserless token（或白名单内的自定义 URL） */
  browserlessKey?: string;
}

export interface ExtractVideoResponse {
  videoUrl: string | null;
  debug?: ExtractDebugInfo;
}

export interface ExtractDebugInfo {
  steps: Array<{ label: string; data?: unknown }>;
}
