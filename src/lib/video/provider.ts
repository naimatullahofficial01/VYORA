export type UploadTarget = {
  /** Where the browser sends the raw file. */
  uploadUrl: string;
  method: "PUT" | "POST";
  headers?: Record<string, string>;
  /** Provider that will own the asset after the upload. */
  provider: "local" | "cloudflare_stream";
  /** Identifier of the created asset, when the provider returns one upfront. */
  providerUid?: string;
};

export type ProviderAsset = {
  providerUid?: string;
  playbackUrl?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
};

export interface VideoProvider {
  name: "local" | "cloudflare_stream";
  createUploadTarget(input: {
    videoId: string;
    fileName: string;
    contentType: string;
  }): Promise<UploadTarget>;
  resolveAsset(input: { videoId: string; providerUid?: string }): Promise<ProviderAsset>;
  deleteAsset(input: { videoId: string; providerUid?: string }): Promise<void>;
}

export function isCloudflareConfigured() {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_STREAM_TOKEN,
  );
}
