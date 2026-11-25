/* eslint-disable @typescript-eslint/no-explicit-any */
import config from '@payload-config'
import { handleServerFunctions, RootLayout } from '@payloadcms/next/layouts'
import React from 'react'
import { spaceGrotesk } from '@/fonts'

import { importMap } from './admin/importMap'

import '@payloadcms/next/css'
import '@/styles/blog-content.css'

type Args = {
  children: React.ReactNode
}

const serverFunction = async (args: any) => {
  'use server'
  return handleServerFunctions({
    ...args,
    config,
    importMap,
  })
}

export default function Layout({ children }: Args) {
  return (
    <RootLayout
      config={config}
      htmlProps={{ className: spaceGrotesk.variable }}
      importMap={importMap}
      serverFunction={serverFunction}
    >
      {children}
    </RootLayout>
  )
}