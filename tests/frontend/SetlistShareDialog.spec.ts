// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { renderSVG } from 'uqr'
import SetlistShareDialog from '../../src/components/SetlistShareDialog.vue'
import { createShare, listShares, revokeShare } from '../../src/services/shareApi'
import { LibraryApiError } from '../../src/services/libraryApi'
vi.mock('../../src/services/shareApi', () => ({ createShare: vi.fn(), listShares: vi.fn(), revokeShare: vi.fn() }))
vi.mock('@nextcloud/vue/components/NcButton', () => ({ default: { template: '<button><slot /></button>' } }))
vi.mock('@nextcloud/vue/components/NcDialog', () => ({ default: { template: '<div role="dialog"><slot /><slot name="actions" /></div>' } }))
let wrapper: VueWrapper
const share = { id: 5, permission: 'read' as const, createdAt: 1, expiresAt: 0 }
const url = 'http://127.0.0.1:8081/apps/songbook/s/' + 'a'.repeat(64)
async function click(label: string): Promise<void> { await wrapper.findAll('button').find(item => item.text() === label)!.trigger('click'); await flushPromises() }
async function open(): Promise<void> { wrapper = mount(SetlistShareDialog, { props: { setlistId: 7 } }); await flushPromises() }
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(listShares).mockResolvedValue({ shares: [], canEdit: true, canCreate: true, maxDays: 0 })
  vi.mocked(createShare).mockResolvedValue({ share, url })
})
afterEach(() => wrapper?.unmount())
it('defaults to a read-only expiring link and explains local tablet reachability', async () => {
  await open(); await click('Link erstellen')
  expect(createShare).toHaveBeenCalledWith(7, 'read', 30)
  expect((wrapper.get('#songbook-share-link').element as HTMLInputElement).value).toBe(url)
  expect(wrapper.text()).toContain('nur auf diesem Computer erreichbar')
  expect(wrapper.text()).toContain('später nicht erneut angezeigt')
})
it('creates an edit link only when chosen and removes its URL after revocation', async () => {
  await open(); await wrapper.get('#songbook-share-permission').setValue('edit')
  await wrapper.get('#songbook-share-days').setValue('7'); await click('Link erstellen')
  expect(createShare).toHaveBeenCalledWith(7, 'edit', 7)
  await click('QR-Code anzeigen')
  await click('Widerrufen')
  expect(revokeShare).toHaveBeenCalledWith(7, 5)
  expect(wrapper.find('#songbook-share-link').exists()).toBe(false)
  expect(wrapper.find('#songbook-share-qr img').exists()).toBe(false)
})
it('shows the QR code for the exact new share URL on request', async () => {
  const editUrl = 'https://songbook.example/apps/songbook/s/' + 'b'.repeat(64)
  vi.mocked(createShare).mockResolvedValueOnce({ share, url })
    .mockResolvedValueOnce({ share: { ...share, id: 6, permission: 'edit' }, url: editUrl })
  await open()
  await click('Link erstellen')
  expect(wrapper.find('#songbook-share-qr img').exists()).toBe(false)
  await click('QR-Code anzeigen')
  const readImage = wrapper.get('#songbook-share-qr img').attributes('src')
  const qrOptions = { ecc: 'M' as const, border: 4, blackColor: '#000', whiteColor: '#fff' }
  expect(readImage).toBe(`data:image/svg+xml,${encodeURIComponent(renderSVG(url, qrOptions))}`)
  await click('QR-Code ausblenden')
  expect(wrapper.find('#songbook-share-qr img').exists()).toBe(false)
  await click('QR-Code anzeigen')
  await wrapper.get('#songbook-share-permission').setValue('edit')
  await click('Link erstellen')
  expect(wrapper.find('#songbook-share-qr img').exists()).toBe(false)
  await click('QR-Code anzeigen')
  expect(wrapper.get('#songbook-share-qr img').attributes('src'))
    .toBe(`data:image/svg+xml,${encodeURIComponent(renderSVG(editUrl, qrOptions))}`)
})
it('disables edit permission without update rights and exposes server expiration caps', async () => {
  vi.mocked(listShares).mockResolvedValue({ shares: [share], canEdit: false, canCreate: true, maxDays: 7 })
  await open()
  expect(wrapper.get('option[value="edit"]').attributes('disabled')).toBeDefined()
  expect(wrapper.text()).toContain('höchstens 7 Tage')
  expect(wrapper.find('#songbook-share-link').exists()).toBe(false)
})
it('shows policy errors and never invents a successful URL', async () => {
  vi.mocked(createShare).mockRejectedValue(new LibraryApiError(403))
  await open(); await click('Link erstellen')
  expect(wrapper.get('[role="alert"]').text()).toContain('Passwortpflicht')
  expect(wrapper.find('#songbook-share-link').exists()).toBe(false)
})
it('keeps revocation available when public sharing is disabled', async () => {
  vi.mocked(listShares).mockResolvedValue({ shares: [share], canEdit: false, canCreate: false, maxDays: 0 })
  await open()
  expect(wrapper.findAll('button').find(button => button.text() === 'Link erstellen')!.attributes('disabled')).toBeDefined()
  await click('Widerrufen')
  expect(revokeShare).toHaveBeenCalledWith(7, 5)
})
