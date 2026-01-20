const env = import.meta.env;

const isDisabled = (value?: string) => value?.toLowerCase() === "false";

export const perfFlags = {
  previewWorker: !isDisabled(env.VITE_PREVIEW_WORKER),
  publishImageWorker: !isDisabled(env.VITE_PUBLISH_IMAGE_WORKER),
  virtualizedFileTree: !isDisabled(env.VITE_VIRTUALIZE_FILE_TREE),
  virtualizedHistory: !isDisabled(env.VITE_VIRTUALIZE_HISTORY),
};
