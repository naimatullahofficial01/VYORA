import { cloudflareStreamProvider } from "./cloudflare-provider";
import { localProvider } from "./local-provider";
import { isCloudflareConfigured, type VideoProvider } from "./provider";

export function getVideoProvider(): VideoProvider {
  return isCloudflareConfigured() ? cloudflareStreamProvider : localProvider;
}

export type { ProviderAsset, UploadTarget, VideoProvider } from "./provider";
