import { createMarkdownParser, processHtml } from "@wemd/core";
import { convertLinksToFootnotes } from "../utils/linkFootnote";
import {
  WORKER_PROTOCOL_VERSION,
  type PreviewParseRequest,
  type PreviewParseResponse,
  type WorkerRequest,
} from "./protocol";

const parser = createMarkdownParser();

const handleParse = (message: PreviewParseRequest): PreviewParseResponse => {
  try {
    const rawHtml = parser.render(message.markdown);
    const previewHtml = message.linkToFootnoteEnabled
      ? convertLinksToFootnotes(rawHtml)
      : rawHtml;
    const styledHtml = processHtml(previewHtml, message.css, false);
    return {
      v: WORKER_PROTOCOL_VERSION,
      kind: "preview:parsed",
      requestId: message.requestId,
      html: styledHtml,
    };
  } catch (error) {
    return {
      v: WORKER_PROTOCOL_VERSION,
      kind: "preview:parsed",
      requestId: message.requestId,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (!message || message.v !== WORKER_PROTOCOL_VERSION) return;
  if (message.kind !== "preview:parse") return;

  const response = handleParse(message);
  self.postMessage(response);
});
