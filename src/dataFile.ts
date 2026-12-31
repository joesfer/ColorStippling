/*
	================================================================================
	Copyright (c) 2013, Jose Esteve. http://www.joesfer.com
	This software is released under the MIT license: https://opensource.org/license/mit
	================================================================================
*/

import type { ColorBasis, Sample, StipplingSettings } from "./stippling.ts";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** XML description of the stippling result, which could be displayed with other applications */
export function toXml(
	samples: Sample[],
	basis: ColorBasis,
	settings: StipplingSettings & { sourceFile: string; dotSizeMultiplier: number },
): string {
	return `<?xml version="1.0" encoding="utf-8"?>
<StipplingSerializedData xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <additiveBlending>${basis.additiveBlending}</additiveBlending>
  <samples>
${samples.map(({ x, y, c }) => `    <Sample_t>
      <x>${x}</x>
      <y>${y}</y>
      <c>${c}</c>
    </Sample_t>
`).join("")}  </samples>
  <settings>
    <dotSizeMultiplier>${settings.dotSizeMultiplier}</dotSizeMultiplier>
    <SourceFile>${escape(settings.sourceFile)}</SourceFile>
    <ImageResizingFactor>${settings.imageResizingFactor}</ImageResizingFactor>
    <TotalSamples>${settings.totalSamples}</TotalSamples>
    <Spacing>${settings.spacing}</Spacing>
    <Retries>${settings.retries}</Retries>
  </settings>
${basis.colors.map(({ name }) => `  <ColorBasis>${name}</ColorBasis>
`).join("")}</StipplingSerializedData>
`;
}
