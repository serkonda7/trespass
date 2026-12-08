// Photo helpers over AppError; codes mapped in shared/error-text.ts. Invisible → 404.
import { appForbidden, appNotFound } from "../errors";

export const photoNotFound = () => appNotFound("PHOTO_NOT_FOUND");
export const photoForbidden = () => appForbidden("PHOTO_FORBIDDEN");
