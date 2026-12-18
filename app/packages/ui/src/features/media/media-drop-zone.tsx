import type { Media } from "@workspace/shared/api-types";
import { cn } from "@workspace/ui/lib/utils";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileTextIcon,
  MusicIcon,
  PlayIcon,
  StarIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";

import { ApiError } from "../api/api-client.ts";
import { usePlatform } from "../app/app-providers.tsx";
import {
  mediaKindOf,
  PAYLOAD_TOO_LARGE_STATUS,
  useDeleteMedia,
  useEntityCoverId,
  useEntityMedia,
  useSetCover,
  useUploadMedia,
} from "./use-entity-media.ts";

const ACCEPTED_FILE_TYPES = "image/*,video/*,audio/*";

/**
 * The entity's media: a dashed drop zone ("Add images, video or audio" + Browse), then the featured
 * file (the cover) with a square "n more images" button beside it. Either one opens the lightbox:
 * a file full screen, a strip of thumbnails along the bottom to jump to any other, and buttons to set
 * it as the cover (the entity's portrait), download it or delete it.
 */
export function MediaDropZone({ entityId }: { entityId: string }) {
  const platform = usePlatform();
  const mediaQuery = useEntityMedia(entityId);
  const uploadMedia = useUploadMedia(entityId);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [uploadErrorMessage, setUploadErrorMessage] = useState<string | null>(null);
  const [openMediaIndex, setOpenMediaIndex] = useState<number | null>(null);

  const mediaItems = mediaQuery.data ?? [];

  async function uploadFiles(files: File[]) {
    if (files.length === 0) {
      return;
    }
    setUploadErrorMessage(null);
    try {
      await uploadMedia.mutateAsync(files);
    } catch (error) {
      setUploadErrorMessage(uploadErrorMessageFor(error));
    }
  }

  async function browseForFiles() {
    const pickedFiles = await platform.pickFiles({
      accept: ACCEPTED_FILE_TYPES,
      allowsMultiple: true,
    });
    await uploadFiles(pickedFiles);
  }

  function handleDragOver(event: DragEvent) {
    const isDraggingFilesNow = event.dataTransfer.types.includes("Files");
    if (!isDraggingFilesNow) {
      return;
    }
    event.preventDefault();
    setIsDraggingFiles(true);
  }

  function handleDragLeave(event: DragEvent) {
    // Leaving for one of the zone's own children isn't leaving the zone.
    const enteredElement = event.relatedTarget;
    const isStillInsideZone =
      enteredElement instanceof Node && event.currentTarget.contains(enteredElement);
    if (!isStillInsideZone) {
      setIsDraggingFiles(false);
    }
  }

  function handleDrop(event: DragEvent) {
    const droppedFiles = [...event.dataTransfer.files];
    if (droppedFiles.length === 0) {
      return;
    }
    event.preventDefault();
    setIsDraggingFiles(false);
    void uploadFiles(droppedFiles);
  }

  return (
    <section
      className="flex flex-col gap-3"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <DropZoneBar
        isDraggingFiles={isDraggingFiles}
        isUploading={uploadMedia.isPending}
        onBrowse={() => void browseForFiles()}
      />
      <UploadError errorMessage={uploadErrorMessage} />
      <MediaGallery entityId={entityId} mediaItems={mediaItems} onOpenMedia={setOpenMediaIndex} />
      <MediaLightbox
        entityId={entityId}
        mediaItems={mediaItems}
        openMediaIndex={openMediaIndex}
        onOpenMediaIndexChange={setOpenMediaIndex}
      />
    </section>
  );
}

function uploadErrorMessageFor(error: unknown) {
  const isTooLarge = error instanceof ApiError && error.status === PAYLOAD_TOO_LARGE_STATUS;
  if (isTooLarge) {
    // The message says which limit was hit and by how much (it comes from the app or the server).
    return error.message;
  }
  return "Upload failed. Check your connection and try again.";
}

function DropZoneBar({
  isDraggingFiles,
  isUploading,
  onBrowse,
}: {
  isDraggingFiles: boolean;
  isUploading: boolean;
  onBrowse: () => void;
}) {
  const dragStateClass = isDraggingFiles
    ? "border-violet-400 bg-violet-50 dark:border-violet-500 dark:bg-violet-950"
    : "border-neutral-300 dark:border-neutral-700";

  let promptText = "Add images, video or audio";
  if (isDraggingFiles) {
    promptText = "Drop to add";
  }
  if (isUploading) {
    promptText = "Uploading…";
  }

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border border-dashed py-2 pr-2 pl-4",
        dragStateClass,
      )}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-neutral-600 dark:text-neutral-400">
        <UploadIcon className="size-4" />
        {promptText}
      </span>
      <button
        type="button"
        className="h-7 rounded-lg border bg-background px-3 text-sm font-medium text-neutral-800 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
        onClick={onBrowse}
      >
        Browse
      </button>
    </div>
  );
}

function UploadError({ errorMessage }: { errorMessage: string | null }) {
  if (!errorMessage) {
    return null;
  }
  return (
    <p className="text-sm text-destructive" role="alert">
      {errorMessage}
    </p>
  );
}

/**
 * Only the featured file is shown (the cover, or the first file if there is no cover), with a button
 * for the rest. Showing every file here made the page very long for an entity with dozens of images.
 */
function MediaGallery({
  entityId,
  mediaItems,
  onOpenMedia,
}: {
  entityId: string;
  mediaItems: Media[];
  onOpenMedia: (mediaIndex: number) => void;
}) {
  const coverId = useEntityCoverId(entityId);
  const coverItem = mediaItems.find((mediaItem) => mediaItem.id === coverId);
  const featuredItem = coverItem ?? mediaItems[0];
  if (!featuredItem) {
    return null;
  }

  const featuredIndex = mediaItems.indexOf(featuredItem);
  const otherItems = mediaItems.filter((mediaItem) => mediaItem.id !== featuredItem.id);
  // "n more images" opens on the first of the others: the featured one is already on the page.
  const firstOtherIndex = mediaItems.findIndex((mediaItem) => mediaItem.id !== featuredItem.id);

  return (
    <div className="grid max-w-80 grid-cols-2 gap-2">
      <FeaturedMediaTile
        mediaItem={featuredItem}
        isCover={featuredItem.id === coverId}
        onOpen={() => onOpenMedia(featuredIndex)}
      />
      <MoreMediaButton otherItems={otherItems} onOpen={() => onOpenMedia(firstOtherIndex)} />
    </div>
  );
}

function FeaturedMediaTile({
  mediaItem,
  isCover,
  onOpen,
}: {
  mediaItem: Media;
  isCover: boolean;
  onOpen: () => void;
}) {
  return (
    <div className="relative aspect-square">
      <button
        type="button"
        className="relative flex size-full items-center justify-center overflow-hidden rounded-lg bg-muted ring-1 ring-border ring-inset hover:ring-2 hover:ring-violet-400"
        title={mediaItem.filename}
        onClick={onOpen}
      >
        <MediaThumbnail mediaItem={mediaItem} />
      </button>
      <CoverBadge isCover={isCover} />
    </div>
  );
}

/** The square button beside the featured file: "36 more images". Nothing when there are no others. */
function MoreMediaButton({ otherItems, onOpen }: { otherItems: Media[]; onOpen: () => void }) {
  if (otherItems.length === 0) {
    return null;
  }
  const otherCount = otherItems.length;
  const otherNoun = nounForOtherMedia(otherItems);

  return (
    <button
      type="button"
      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg bg-muted text-sm text-muted-foreground ring-1 ring-border ring-inset hover:ring-2 hover:ring-violet-400"
      aria-label={`${otherCount} more ${otherNoun}`}
      onClick={onOpen}
    >
      <span className="text-2xl font-medium text-foreground">{otherCount}</span>
      <span>more {otherNoun}</span>
    </button>
  );
}

/** "image" or "images" when they all are images, otherwise "file" or "files" (video, audio, PDFs…). */
function nounForOtherMedia(otherItems: Media[]) {
  const areAllImages = otherItems.every((mediaItem) => mediaKindOf(mediaItem.mime) === "image");
  const isSingle = otherItems.length === 1;
  if (areAllImages) {
    if (isSingle) {
      return "image";
    }
    return "images";
  }
  if (isSingle) {
    return "file";
  }
  return "files";
}

function CoverBadge({ isCover }: { isCover: boolean }) {
  if (!isCover) {
    return null;
  }
  return (
    <span
      className="pointer-events-none absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-violet-600 text-white"
      title="Cover"
    >
      <StarIcon className="size-2.5 fill-current" />
    </span>
  );
}

function MediaThumbnail({ mediaItem }: { mediaItem: Media }) {
  const platform = usePlatform();
  const mediaUrl = platform.mediaUrl(mediaItem.id);
  const mediaKind = mediaKindOf(mediaItem.mime);

  if (mediaKind === "image") {
    return (
      <img
        src={mediaUrl}
        alt={mediaItem.filename}
        loading="lazy"
        draggable={false}
        className="size-full object-cover"
      />
    );
  }
  if (mediaKind === "video") {
    return (
      <>
        {/* #t=0.1 makes the browser show a frame instead of black. */}
        <video
          src={`${mediaUrl}#t=0.1`}
          preload="metadata"
          muted
          className="size-full object-cover"
        />
        <span className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-black/55 text-white">
          <PlayIcon className="size-3.5 fill-current" />
        </span>
      </>
    );
  }
  return <FileThumbnail mediaItem={mediaItem} isAudio={mediaKind === "audio"} />;
}

function FileThumbnail({ mediaItem, isAudio }: { mediaItem: Media; isAudio: boolean }) {
  const FileKindIcon = isAudio ? MusicIcon : FileTextIcon;
  return (
    <span className="flex max-w-full flex-col items-center gap-1.5 p-2 text-center text-xs text-muted-foreground">
      <FileKindIcon className="size-5" />
      <span className="max-w-full truncate">{mediaItem.filename}</span>
    </span>
  );
}

type MediaLightboxProps = {
  entityId: string;
  mediaItems: Media[];
  openMediaIndex: number | null;
  onOpenMediaIndexChange: (mediaIndex: number | null) => void;
};

/** One file full screen, with arrows (and arrow keys) to step through the rest. */
function MediaLightbox({
  entityId,
  mediaItems,
  openMediaIndex,
  onOpenMediaIndexChange,
}: MediaLightboxProps) {
  if (openMediaIndex === null) {
    return null;
  }
  const openMediaItem = mediaItems[openMediaIndex];
  if (!openMediaItem) {
    return null;
  }
  return (
    <OpenLightbox
      entityId={entityId}
      mediaItems={mediaItems}
      openMediaIndex={openMediaIndex}
      openMediaItem={openMediaItem}
      onOpenMediaIndexChange={onOpenMediaIndexChange}
    />
  );
}

function OpenLightbox({
  entityId,
  mediaItems,
  openMediaIndex,
  openMediaItem,
  onOpenMediaIndexChange,
}: MediaLightboxProps & { openMediaIndex: number; openMediaItem: Media }) {
  function closeLightbox() {
    onOpenMediaIndexChange(null);
  }

  /** Move forwards (1) or backwards (-1), wrapping around at either end. */
  function stepBy(stepSize: number) {
    const mediaCount = mediaItems.length;
    const nextIndex = (openMediaIndex + stepSize + mediaCount) % mediaCount;
    onOpenMediaIndexChange(nextIndex);
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        stepBy(1);
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepBy(-1);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  });

  const hasSeveralItems = mediaItems.length > 1;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-neutral-950/90 text-neutral-100"
      role="dialog"
      aria-label={openMediaItem.filename}
    >
      <LightboxBar
        entityId={entityId}
        mediaItem={openMediaItem}
        positionText={`${openMediaIndex + 1}/${mediaItems.length}`}
        onClose={closeLightbox}
      />
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-4">
        <LightboxStepButton
          direction="previous"
          isShown={hasSeveralItems}
          onStep={() => stepBy(-1)}
        />
        <LightboxStage mediaItem={openMediaItem} />
        <LightboxStepButton direction="next" isShown={hasSeveralItems} onStep={() => stepBy(1)} />
      </div>
      <LightboxThumbnailStrip
        mediaItems={mediaItems}
        openMediaIndex={openMediaIndex}
        onSelectMedia={onOpenMediaIndexChange}
      />
    </div>,
    document.body,
  );
}

/**
 * A row of thumbnails along the bottom, one per file, each 128x128 (56x56 on a phone) so they're easy to hit
 * and recognise. The open one is outlined, and the row scrolls to keep it in view as you step through.
 */
function LightboxThumbnailStrip({
  mediaItems,
  openMediaIndex,
  onSelectMedia,
}: {
  mediaItems: Media[];
  openMediaIndex: number;
  onSelectMedia: (mediaIndex: number) => void;
}) {
  const openThumbnailRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    openThumbnailRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [openMediaIndex]);

  const hasSeveralItems = mediaItems.length > 1;
  if (!hasSeveralItems) {
    return null;
  }

  return (
    <ul className="flex shrink-0 gap-2 overflow-x-auto border-t border-white/10 p-2">
      {mediaItems.map((mediaItem, mediaIndex) => {
        const isOpen = mediaIndex === openMediaIndex;
        // An outline, not a ring: the image would cover a ring drawn inside the button.
        // Dimmed with brightness, not opacity: a see-through thumbnail shows the page behind it.
        let stateClasses = "brightness-60 hover:brightness-100";
        if (isOpen) {
          stateClasses = "outline-2 -outline-offset-2 outline-violet-400";
        }
        return (
          <li key={mediaItem.id} className="shrink-0">
            <button
              ref={isOpen ? openThumbnailRef : undefined}
              type="button"
              className={cn(
                "relative flex size-14 items-center justify-center overflow-hidden rounded-lg bg-neutral-800 sm:size-32",
                stateClasses,
              )}
              title={mediaItem.filename}
              aria-label={mediaItem.filename}
              aria-current={isOpen}
              onClick={() => onSelectMedia(mediaIndex)}
            >
              <MediaThumbnail mediaItem={mediaItem} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function LightboxBar({
  entityId,
  mediaItem,
  positionText,
  onClose,
}: {
  entityId: string;
  mediaItem: Media;
  positionText: string;
  onClose: () => void;
}) {
  const platform = usePlatform();
  const deleteMedia = useDeleteMedia(entityId);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  async function deleteThisMedia() {
    await deleteMedia.mutateAsync(mediaItem.id);
    setIsConfirmingDelete(false);
    onClose();
  }

  return (
    <div className="flex items-center gap-1.5 px-4 py-2.5 text-sm">
      <span className="min-w-0 flex-1 truncate">
        {mediaItem.filename}{" "}
        <span className="text-neutral-400">
          · {formatFileSize(mediaItem.size)} · {positionText}
        </span>
      </span>
      <CoverToggleButton entityId={entityId} mediaItem={mediaItem} />
      <a
        className={LIGHTBOX_BUTTON_CLASSES}
        href={platform.mediaUrl(mediaItem.id)}
        download={mediaItem.filename}
      >
        <DownloadIcon className="size-3.5" />
        Download
      </a>
      <DeleteMediaButton
        mediaItem={mediaItem}
        isConfirming={isConfirmingDelete}
        isDeleting={deleteMedia.isPending}
        onAskToDelete={() => setIsConfirmingDelete(true)}
        onCancelDelete={() => setIsConfirmingDelete(false)}
        onConfirmDelete={() => void deleteThisMedia()}
      />
      <button
        type="button"
        className={LIGHTBOX_BUTTON_CLASSES}
        aria-label="Close"
        onClick={onClose}
      >
        <XIcon className="size-4" />
      </button>
    </div>
  );
}

const LIGHTBOX_BUTTON_CLASSES =
  "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-neutral-200 hover:bg-white/10";

/** Images can be the entity's cover (its portrait). Clicking the current cover clears it. */
function CoverToggleButton({ entityId, mediaItem }: { entityId: string; mediaItem: Media }) {
  const coverId = useEntityCoverId(entityId);
  const setCover = useSetCover(entityId);
  const isImage = mediaKindOf(mediaItem.mime) === "image";
  if (!isImage) {
    return null;
  }

  const isCover = mediaItem.id === coverId;
  const newCoverId = isCover ? null : mediaItem.id;
  const buttonText = isCover ? "Cover" : "Set as cover";
  const starFillClass = isCover ? "fill-current" : "";

  return (
    <button
      type="button"
      className={LIGHTBOX_BUTTON_CLASSES}
      onClick={() => setCover.mutate(newCoverId)}
    >
      <StarIcon className={cn("size-3.5", starFillClass)} />
      {buttonText}
    </button>
  );
}

function DeleteMediaButton({
  mediaItem,
  isConfirming,
  isDeleting,
  onAskToDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  mediaItem: Media;
  isConfirming: boolean;
  isDeleting: boolean;
  onAskToDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  if (!isConfirming) {
    return (
      <button
        type="button"
        className={cn(LIGHTBOX_BUTTON_CLASSES, "text-red-300")}
        onClick={onAskToDelete}
      >
        <Trash2Icon className="size-3.5" />
        Delete
      </button>
    );
  }

  const isImage = mediaKindOf(mediaItem.mime) === "image";
  let confirmText = "Delete this file?";
  if (isImage) {
    confirmText = "Delete? Copies in the text will break.";
  }

  return (
    <span className="flex items-center gap-1.5">
      <span className="text-neutral-300">{confirmText}</span>
      <button
        type="button"
        className={cn(LIGHTBOX_BUTTON_CLASSES, "bg-red-600 text-white hover:bg-red-500")}
        disabled={isDeleting}
        onClick={onConfirmDelete}
      >
        Delete
      </button>
      <button type="button" className={LIGHTBOX_BUTTON_CLASSES} onClick={onCancelDelete}>
        Cancel
      </button>
    </span>
  );
}

function LightboxStepButton({
  direction,
  isShown,
  onStep,
}: {
  direction: "previous" | "next";
  isShown: boolean;
  onStep: () => void;
}) {
  if (!isShown) {
    return null;
  }
  const isPrevious = direction === "previous";
  const StepIcon = isPrevious ? ChevronLeftIcon : ChevronRightIcon;
  const sideClass = isPrevious ? "left-4" : "right-4";
  const label = isPrevious ? "Previous" : "Next";

  return (
    <button
      type="button"
      className={cn(
        "absolute top-1/2 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/60",
        sideClass,
      )}
      aria-label={label}
      onClick={onStep}
    >
      <StepIcon className="size-5" />
    </button>
  );
}

function LightboxStage({ mediaItem }: { mediaItem: Media }) {
  const platform = usePlatform();
  const mediaUrl = platform.mediaUrl(mediaItem.id);
  const mediaKind = mediaKindOf(mediaItem.mime);

  if (mediaKind === "image") {
    return (
      <img
        src={mediaUrl}
        alt={mediaItem.filename}
        className="max-h-full max-w-full object-contain"
      />
    );
  }
  if (mediaKind === "video") {
    return (
      <video
        key={mediaItem.id}
        src={mediaUrl}
        controls
        autoPlay
        className="max-h-full max-w-full"
      />
    );
  }
  if (mediaKind === "audio") {
    return (
      <div className="flex flex-col items-center gap-4 text-neutral-300">
        <MusicIcon className="size-10" />
        <audio key={mediaItem.id} src={mediaUrl} controls autoPlay />
      </div>
    );
  }
  // PDFs open in a tab of their own: browsers won't show a PDF inside a sandboxed frame.
  const isPdf = mediaItem.mime === "application/pdf";
  if (isPdf) {
    return (
      <div className="flex flex-col items-center gap-4 text-neutral-300">
        <FileTextIcon className="size-10" />
        <a
          href={mediaUrl}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4 hover:text-white"
        >
          Open the PDF
        </a>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4 text-neutral-300">
      <FileTextIcon className="size-10" />
      <span>No preview for this file type.</span>
    </div>
  );
}

function formatFileSize(sizeInBytes: number) {
  const bytesPerKilobyte = 1024;
  const bytesPerMegabyte = bytesPerKilobyte * 1024;
  if (sizeInBytes < bytesPerKilobyte) {
    return `${sizeInBytes} B`;
  }
  if (sizeInBytes < bytesPerMegabyte) {
    const sizeInKilobytes = sizeInBytes / bytesPerKilobyte;
    return `${sizeInKilobytes.toFixed(0)} KB`;
  }
  const sizeInMegabytes = sizeInBytes / bytesPerMegabyte;
  return `${sizeInMegabytes.toFixed(1)} MB`;
}
