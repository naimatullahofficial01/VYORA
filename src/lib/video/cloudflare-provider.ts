import type { ProviderAsset, UploadTarget, VideoProvider } from "./provider";

const API_BASE = "https://api.cloudflarestream.com";

type DirectUploadResponse = {
  success: boolean;
  errors: Array<{ code: number; message: string }>;
  result: {
    uploadURL: string;
    uid: string;
    scheduledDeletion?: string;
    meta?: { name?: string };
  };
};

function requireCredentials() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_STREAM_TOKEN;
  if (!accountId || !token) {
    throw new Error(
      "Cloudflare Stream is not configured. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_STREAM_TOKEN.",
    );
  }
  return { accountId, token };
}

export const cloudflareStreamProvider: VideoProvider = {
  name: "cloudflare_stream",

  async createUploadTarget({ fileName }): Promise<UploadTarget> {
    const { accountId, token } = requireCredentials();

    const response = await fetch(
      `${API_BASE}/accounts/${accountId}/stream/direct_upload`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          maxDurationSeconds: 3600,
          meta: { name: fileName },
          requireSignedURLs: false,
          expiry: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
        }),
      },
    );

    const payload = (await response.json()) as DirectUploadResponse;
    if (!response.ok || !payload.success) {
      const message = payload.errors?.map((e) => e.message).join(", ") ?? "Unknown error";
      throw new Error(`Cloudflare direct upload failed: ${message}`);
    }

    return {
      uploadUrl: payload.result.uploadURL,
      method: "POST",
      provider: "cloudflare_stream",
      providerUid: payload.result.uid,
    };
  },

  async resolveAsset({ providerUid }): Promise<ProviderAsset> {
    if (!providerUid) return {};
    const { accountId, token } = requireCredentials();

    const response = await fetch(
      `${API_BASE}/accounts/${accountId}/stream/${providerUid}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) return {};

    const payload = (await response.json()) as {
      success: boolean;
      result: {
        status: string;
        duration?: number;
        width?: number;
        height?: number;
        thumbnail?: string;
        uid: string;
      };
    };
    if (!payload.success) return {};

    const result = payload.result;
    return {
      providerUid: result.uid,
      playbackUrl: `https://customer-${accountId}.cloudflarestream.com/${result.uid}/manifest/video.m3u8`,
      thumbnailUrl: result.thumbnail,
      durationSeconds: result.duration,
      width: result.width,
      height: result.height,
    };
  },

  async deleteAsset({ providerUid }): Promise<void> {
    if (!providerUid) return;
    const { accountId, token } = requireCredentials();
    await fetch(`${API_BASE}/accounts/${accountId}/stream/${providerUid}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};
