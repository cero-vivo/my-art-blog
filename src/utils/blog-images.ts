import migratedUrls from "./blog-image-urls.json";

export const ARTICLE_IMAGE_PLACEHOLDER = "/images/article-placeholder.svg";
const urls: Readonly<Record<string, string>> = migratedUrls;

export function resolveBlogImage(source?: string | null): string {
  if (!source?.trim()) return ARTICLE_IMAGE_PLACEHOLDER;
  const url = source.trim();
  return Object.prototype.hasOwnProperty.call(urls, url) ? urls[url] : url;
}

export function isMigratedBlogImage(url: string): boolean {
  return url.startsWith("https://firebasestorage.googleapis.com/v0/b/my-art-blog-6140d.appspot.com/o/blog-images%2F");
}
