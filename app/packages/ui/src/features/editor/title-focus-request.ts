// A just-created entity opens with its name selected, so you can type the real name straight away.
// The sidebar's + asks for it here; the entity page takes the request when it opens that entity.

let entityIdWaitingForTitleFocus: string | null = null;

export function requestTitleFocus(entityId: string) {
  entityIdWaitingForTitleFocus = entityId;
}

/** True once for the entity that asked, then forgotten. */
export function takeTitleFocusRequest(entityId: string) {
  const isRequested = entityIdWaitingForTitleFocus === entityId;
  if (isRequested) {
    entityIdWaitingForTitleFocus = null;
  }
  return isRequested;
}
