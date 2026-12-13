import type { ProviderAsset, UploadTarget, VideoProvider } from "./provider";

export const localProvider: VideoProvider = {
  name: "local",

  async createUploadTarget({ videoId }): Promise<UploadTarget> {
    return {
      uploadUrl: `/api/videos/${videoId}/content`,
      method: "PUT",
      provider: "local",
    };
  },

  async resolveAsset(): Promise<ProviderAsset> {
    return {};
  },

  async deleteAsset(): Promise<void> {},
};
