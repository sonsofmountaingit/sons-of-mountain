'use client'

// Render from the /rsc entrypoint: the default entry bundles the whole visual
// editor (~128 KB gz) of which ~95 % never runs in published-page render mode.
import { Render } from '@puckeditor/core/rsc'
import { puckConfig } from '@/puck/config'
import type { Data } from '@puckeditor/core'

export function PuckRender({ data }: { data: Data }) {
  // rsc Render is strictly typed against the concrete config; callers pass the loose Data shape
  return <Render config={puckConfig} data={data as never} />
}
