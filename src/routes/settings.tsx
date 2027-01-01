import { createFileRoute } from '@tanstack/react-router'
import { SettingsPage } from '@/features/settings/settings-page'
import { fetchArchiveList } from '@/server/records'

export const Route = createFileRoute('/settings')({
  component: () => <SettingsPage probePath={Route.useLoaderData().probePath} />,
  head: () => ({ meta: [{ title: '设置 · Rere7mi' }] }),
  loader: async () => {
    const result = await fetchArchiveList({ data: { view: 'files', pageSize: 1 } })
    return { probePath: result.files[0]?.relativePath ?? null }
  },
})
