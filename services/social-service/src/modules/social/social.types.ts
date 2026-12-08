import type {
  SocialApprovalStatus,
  SocialContentType,
  SocialPlatform,
  SocialPostStatus,
} from "../../../../../shared/models";
import type { ListQuery } from "../../../../../shared/utils";

export interface SocialCredentials {
  youtubeToken?: string;
  youtubeRefreshToken?: string;
  youtubeClientId?: string;
  youtubeClientSecret?: string;
  youtubeRedirectUri?: string;
  youtubeChannelId?: string;
  youtubeApiKey?: string;
  onYoutubeTokenRefreshed?: (accessToken: string) => Promise<void> | void;
  metaAppId?: string;
  metaAppSecret?: string;
  metaRedirectUri?: string;
  metaGraphVersion?: string;
  metaConfigId?: string;
  facebookPageId?: string;
  facebookToken?: string;
  instagramAccountId?: string;
  instagramToken?: string;
  instagramRedirectUri?: string;
}

export interface SocialMetricsSummary {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  reach: number;
  impressions: number;
  engagement: number;
}

export interface SocialFeedItem {
  id: string;
  platform: SocialPlatform;
  contentType: string;
  title: string;
  caption: string;
  mediaUrl: string;
  permalink: string;
  publishedAt: string;
  metrics: SocialMetricsSummary;
  recentComments?: Array<{
    id: string;
    author: string;
    message: string;
    createdAt: string;
  }>;
}

export interface CreateSocialPostBody {
  id?: string;
  platform?: SocialPlatform | string;
  contentType?: SocialContentType | string;
  title?: string;
  caption?: string;
  description?: string;
  mediaUrl?: string;
  mediaUrls?: string[] | string;
  privacyStatus?: "public" | "unlisted" | "private" | string;
  tags?: string[] | string;
  projectId?: string;
  connectionId?: string;
  clientProfile?: string;
  status?: SocialPostStatus | string;
  scheduledAt?: string | Date | null;
  requireApproval?: boolean | string;
  publishNow?: boolean | string;
  isActive?: boolean | string;
  isDeleted?: boolean | string;
  createdBy?: string;
  userId?: string;
}

export interface ApproveSocialPostBody {
  decision?: "approved" | "rejected" | string;
  approvalStatus?: SocialApprovalStatus | string;
  rejectionReason?: string;
  publishNow?: boolean | string;
}

export interface SocialPostListQuery extends ListQuery {
  platform?: string;
  status?: SocialPostStatus | string;
  approvalStatus?: SocialApprovalStatus | string;
  projectId?: string;
}

export interface SocialAnalyticsQuery {
  platform?: string;
  startDate?: string;
  endDate?: string;
  projectId?: string;
}

export interface OAuthExchangeBody {
  code?: string;
  state?: string;
  redirectUri?: string;
  projectId?: string;
  clientProfile?: string;
}

export interface GenerateSocialAiBody {
  platform?: SocialPlatform | string;
  contentType?: SocialContentType | string;
  prompt?: string;
  tone?: string;
  projectId?: string;
}

export interface SaveSocialCredentialsBody {
  projectId?: string;
  platform?: SocialPlatform | string;
  youtubeClientId?: string;
  youtubeClientSecret?: string;
  youtubeRedirectUri?: string;
  youtubeApiKey?: string;
  youtubeChannelId?: string;
  youtubeAccessToken?: string;
  youtubeRefreshToken?: string;
  metaAppId?: string;
  metaAppSecret?: string;
  metaConfigId?: string;
  metaGraphVersion?: string;
  facebookPageId?: string;
  facebookPageAccessToken?: string;
  instagramBusinessAccountId?: string;
  instagramAccessToken?: string;
  [key: string]: string | undefined;
}
