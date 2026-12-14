"use client";

import Image from "next/image";
import { useState } from "react";
import {
  ARTICLE_IMAGE_PLACEHOLDER,
  isMigratedBlogImage,
  resolveBlogImage,
} from "@/utils/blog-images";

type Props = { source?: string; title: string; className: string };

export function ArticleCover({ source, title, className }: Props) {
  const resolved = resolveBlogImage(source);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const image = failedSource === resolved ? ARTICLE_IMAGE_PLACEHOLDER : resolved;
  return (
    <Image
      src={image}
      alt={title}
      width={200}
      height={242}
      className={className}
      unoptimized={isMigratedBlogImage(image) || image === ARTICLE_IMAGE_PLACEHOLDER}
      onError={() => setFailedSource(resolved)}
    />
  );
}
