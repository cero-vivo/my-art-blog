import migratedUrls from "./blog-image-urls.json";

export const ARTICLE_IMAGE_PLACEHOLDER = "/images/article-placeholder.svg";
const urls: Readonly<Record<string, string>> = migratedUrls;

export function resolveBlogImage(source?: string | null): string {
  if (!source?.trim()) return ARTICLE_IMAGE_PLACEHOLDER;
  const url = source.trim();
  return Object.prototype.hasOwnProperty.call(urls, url) ? urls[url] : url;
}

export function isMigratedBlogImage(url: string): boolean {
  return /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/my-art-blog-6140d\.appspot\.com\/o\/articles%2F[A-Za-z0-9_-]+%2F[A-Za-z0-9_-]+%2Fcover(?:-[a-f0-9]{32})?\.webp\?alt=media$/.test(url);
}
