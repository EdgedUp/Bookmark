export { PresentationPanel, type PresentationPanelProps } from './PresentationPanel';
export {
  CAPTURE_VIEWS,
  boundsCenter,
  boundsDiagonal,
  captureBoardViews,
  collectSvgElements,
  findViewerCanvas,
  looksBlankJpeg,
  normalizeBounds,
  normalizeSvgForRaster,
  poseForView,
  rasterizeDeckSvgs,
  rasterizeSvg,
  svgDataUrl,
  type CaptureBounds,
  type CaptureOptions,
  type CaptureViewDef,
  type CaptureViewId,
  type CaptureViewer,
  type RasterizeDeckOptions,
  type SvgElementRef,
} from './capture';
export { buildPresentationData, type PresentationInput, type PresentationLayerInput } from './data';
export { AUDIENCE_PRESETS, buildDeck } from './deck';
export {
  deckAppendixJson,
  deckTablesCsv,
  deckToHtml,
  deckToMarkdown,
  deckToPdf,
  deckToPptx,
  presentationFileName,
} from './exporters';
export * from './types';
