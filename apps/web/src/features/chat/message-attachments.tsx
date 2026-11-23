import type { AttachmentDto } from "@chat/shared";
import { Download, FileText } from "lucide-react";
import { resolveAssetUrl } from "@/lib/env";
import { formatFileSize } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Largest size an inline image is shown at; the full image opens in a new tab. */
const MAX_IMAGE_PREVIEW_PX = 280;

export function MessageAttachments({
  attachments,
  isSentByCurrentUser,
}: {
  attachments: AttachmentDto[];
  isSentByCurrentUser: boolean;
}) {
  const images = attachments.filter((attachment) => attachment.kind === "IMAGE");
  const files = attachments.filter((attachment) => attachment.kind === "FILE");

  return (
    <div className={cn("flex flex-col gap-1", isSentByCurrentUser ? "items-end" : "items-start")}>
      {images.length > 0 && (
        <div className={cn("grid gap-1", images.length > 1 && "grid-cols-2")}>
          {images.map((image) => (
            <ImagePreview key={image.id} image={image} isInGrid={images.length > 1} />
          ))}
        </div>
      )}
      {files.map((file) => (
        <FileChip key={file.id} file={file} />
      ))}
    </div>
  );
}

function ImagePreview({ image, isInGrid }: { image: AttachmentDto; isInGrid: boolean }) {
  const imageUrl = resolveAssetUrl(image.url);
  const previewSize = isInGrid ? MAX_IMAGE_PREVIEW_PX / 2 : MAX_IMAGE_PREVIEW_PX;
  // Reserve the right amount of space before the image loads, so the chat doesn't jump.
  const aspectRatio = image.widthPx && image.heightPx ? image.widthPx / image.heightPx : 1;

  return (
    <a href={imageUrl} target="_blank" rel="noreferrer" title={image.originalFileName}>
      <img
        src={imageUrl}
        alt={image.originalFileName}
        loading="lazy"
        className={cn(
          "rounded-xl bg-muted object-cover transition-opacity hover:opacity-90",
          isInGrid && "aspect-square",
        )}
        style={
          isInGrid
            ? { width: previewSize }
            : {
                width: Math.min(previewSize, previewSize * aspectRatio),
                aspectRatio: String(aspectRatio),
              }
        }
      />
    </a>
  );
}

function FileChip({ file }: { file: AttachmentDto }) {
  return (
    <a
      href={resolveAssetUrl(file.url)}
      download={file.originalFileName}
      className="group flex max-w-64 items-center gap-2.5 rounded-xl border bg-background px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
    >
      <FileText className="size-8 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{file.originalFileName}</div>
        <div className="text-xs text-muted-foreground">{formatFileSize(file.sizeBytes)}</div>
      </div>
      <Download className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
    </a>
  );
}
