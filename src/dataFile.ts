/*
	================================================================================
	Copyright (c) 2013, Jose Esteve. http://www.joesfer.com
	All rights reserved.

	Redistribution and use in source and binary forms, with or without modification,
	are permitted provided that the following conditions are met:

	* Redistributions of source code must retain the above copyright notice, this
	  list of conditions and the following disclaimer.

	* Redistributions in binary form must reproduce the above copyright notice,
	  this list of conditions and the following disclaimer in the documentation
	  and/or other materials provided with the distribution.

	* Neither the name of the organization nor the names of its contributors may
	  be used to endorse or promote products derived from this software without
	  specific prior written permission.

	THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
	ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
	WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
	DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
	ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
	(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
	LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
	ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
	(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
	SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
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
