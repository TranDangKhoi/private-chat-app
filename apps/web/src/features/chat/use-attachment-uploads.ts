import { type AttachmentDto, MAX_ATTACHMENTS_PER_MESSAGE } from "@chat/shared";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { formatFileSize } from "@/lib/format";
import { uploadAttachment } from "./chat-queries";

/**
 * Checked in the browser for quick feedback. The server enforces its own limit
 * (`MAX_UPLOAD_BYTES` in apps/api/.env), so keep the two in sync.
 */
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export interface PendingAttachment {
  /** Only used in the browser, before the server assigns a real id. */
  localId: string;
  file: File;
  /** Object URL for showing an image thumbnail before the upload finishes. */
  previewUrl: string | null;
  status: "uploading" | "uploaded" | "failed";
  uploadedAttachment: AttachmentDto | null;
}

/**
 * Uploads files as soon as they are picked, so sending the message later is instant.
 * The message itself only carries the uploaded attachment ids.
 */
export function useAttachmentUploads() {
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);

  // Free thumbnail object URLs when the composer goes away.
  const pendingAttachmentsRef = useRef(pendingAttachments);
  useEffect(() => {
    pendingAttachmentsRef.current = pendingAttachments;
  }, [pendingAttachments]);
  useEffect(() => () => pendingAttachmentsRef.current.forEach(revokePreviewUrl), []);

  const updatePendingAttachment = (localId: string, changes: Partial<PendingAttachment>) =>
    setPendingAttachments((current) =>
      current.map((pending) =>
        pending.localId === localId ? { ...pending, ...changes } : pending,
      ),
    );

  const addFiles = (files: File[]) => {
    const remainingSlots = MAX_ATTACHMENTS_PER_MESSAGE - pendingAttachmentsRef.current.length;
    if (files.length > remainingSlots) {
      toast.error(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message`);
    }

    const acceptedFiles = files.slice(0, Math.max(remainingSlots, 0)).filter((file) => {
      if (file.size <= MAX_FILE_SIZE_BYTES) return true;
      toast.error(`${file.name} is too large (max ${formatFileSize(MAX_FILE_SIZE_BYTES)})`);
      return false;
    });

    const newPendingAttachments = acceptedFiles.map((file): PendingAttachment => ({
      localId: crypto.randomUUID(),
      file,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
      status: "uploading",
      uploadedAttachment: null,
    }));
    setPendingAttachments((current) => [...current, ...newPendingAttachments]);

    for (const pending of newPendingAttachments) {
      uploadAttachment(pending.file)
        .then((uploadedAttachment) =>
          updatePendingAttachment(pending.localId, { status: "uploaded", uploadedAttachment }),
        )
        .catch((error: unknown) => {
          updatePendingAttachment(pending.localId, { status: "failed" });
          toast.error(
            `${pending.file.name}: ${error instanceof Error ? error.message : "upload failed"}`,
          );
        });
    }
  };

  const removeAttachment = (localId: string) =>
    setPendingAttachments((current) => {
      const removed = current.find((pending) => pending.localId === localId);
      if (removed) revokePreviewUrl(removed);
      return current.filter((pending) => pending.localId !== localId);
    });

  const clearAttachments = () =>
    setPendingAttachments((current) => {
      current.forEach(revokePreviewUrl);
      return [];
    });

  const uploadedAttachmentIds = pendingAttachments.flatMap((pending) =>
    pending.uploadedAttachment ? [pending.uploadedAttachment.id] : [],
  );

  return {
    pendingAttachments,
    uploadedAttachmentIds,
    isUploading: pendingAttachments.some((pending) => pending.status === "uploading"),
    hasFailedUploads: pendingAttachments.some((pending) => pending.status === "failed"),
    addFiles,
    removeAttachment,
    clearAttachments,
  };
}

function revokePreviewUrl(pending: PendingAttachment) {
  if (pending.previewUrl) URL.revokeObjectURL(pending.previewUrl);
}
