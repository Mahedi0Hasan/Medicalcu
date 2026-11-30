import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listLocalBills } from '../services/billingService'
import { renderApp } from './renderApp'

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

const finalAmount = () => screen.getByTestId('final-amount').textContent
const grandTotal = () => screen.getByTestId('grand-total').textContent

async function addDemo(user: ReturnType<typeof renderApp>['user'], query: string, label: RegExp) {
  const search = screen.getByRole('searchbox', { name: /search medicine/i })
  await user.clear(search)
  await user.type(search, query)
  await user.click(await screen.findByRole('button', { name: label }))
}

describe('dashboard workflow', () => {
  it('searches, adds medicines and totals them', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await addDemo(user, 'omeprazole', /add demoome 20 mg/i)
    expect(screen.getAllByTestId('bill-row')).toHaveLength(2)
    expect(grandTotal()).toBe('৳60.00') // 10 + 50 (demo prices)
    expect(screen.getAllByText(/demo/i).length).toBeGreaterThan(0)
  })

  it('labels demo results as not real prices', async () => {
    const { user } = renderApp()
    await user.type(screen.getByRole('searchbox', { name: /search medicine/i }), 'cefixime')
    expect(await screen.findByText('DEMO – not a real price')).toBeInTheDocument()
  })

  it('changes quantity with the stepper and by typing decimals', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await user.click(screen.getByRole('button', { name: 'Increase DemoPara 500 mg' }))
    expect(finalAmount()).toBe('৳20.00')
    const qty = screen.getByRole('textbox', { name: 'Quantity DemoPara 500 mg' })
    await user.clear(qty)
    await user.type(qty, '2.5')
    expect(finalAmount()).toBe('৳25.00')
    await user.clear(qty)
    await user.type(qty, '-1')
    expect(qty).toHaveAttribute('aria-invalid', 'true')
    expect(finalAmount()).toBe('৳25.00') // an invalid entry never changes the bill
    await user.tab() // leaving the field restores the last valid quantity
    expect(qty).toHaveValue('2.5')
    expect(qty).toHaveAttribute('aria-invalid', 'false')
  })

  it('applies a percentage discount instantly and validates it', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demoazi', /add demoazi 500 mg/i) // ৳105.00
    const discount = screen.getByTestId('discount-input')
    await user.type(discount, '10')
    expect(screen.getByTestId('discount-amount').textContent).toBe('−৳10.50')
    expect(finalAmount()).toBe('৳94.50')
    await user.clear(discount)
    await user.type(discount, '100')
    expect(finalAmount()).toBe('৳0.00')
    await user.clear(discount)
    await user.type(discount, '150')
    expect(screen.getByRole('alert')).toHaveTextContent(/0 to 100/)
    expect(screen.getByRole('button', { name: /save bill/i })).toBeDisabled()
    await user.clear(discount)
    expect(finalAmount()).toBe('৳105.00') // empty = 0%
  })

  it('adds a medicine manually and edits a row', async () => {
    const { user } = renderApp()
    await user.click(screen.getAllByRole('button', { name: /add manually/i })[0])
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/medicine name/i), 'Local Syrup')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(within(dialog).getByText(/valid price/i)).toBeInTheDocument() // price is required
    await user.type(within(dialog).getByLabelText(/price per pack/i), '85.50')
    const qty = within(dialog).getByLabelText(/quantity/i)
    await user.clear(qty)
    await user.type(qty, '2')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(grandTotal()).toBe('৳171.00')

    await user.click(screen.getByRole('button', { name: 'Edit Local Syrup' }))
    const edit = screen.getByRole('dialog')
    const price = within(edit).getByLabelText(/price for: whole pack/i)
    await user.clear(price)
    await user.type(price, '90')
    await user.click(within(edit).getByRole('button', { name: 'Save' }))
    expect(grandTotal()).toBe('৳180.00')

    // remembered manual medicine is now searchable
    await user.type(screen.getByRole('searchbox', { name: /search medicine/i }), 'local syrup')
    expect(await screen.findByRole('button', { name: /add local syrup/i })).toBeInTheDocument()
  })

  it('removes a medicine and clears the bill', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await addDemo(user, 'democet', /add democet 10 mg/i)
    await user.click(screen.getByRole('button', { name: 'Delete DemoPara 500 mg' }))
    expect(screen.getAllByTestId('bill-row')).toHaveLength(1)
    expect(grandTotal()).toBe('৳25.00')
    await user.click(screen.getByRole('button', { name: /clear bill/i }))
    expect(screen.queryAllByTestId('bill-row')).toHaveLength(0)
    expect(grandTotal()).toBe('৳0.00')
  })

  it('saves a bill and shows it in history, where it can be searched and deleted', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await user.type(screen.getByTestId('discount-input'), '5')
    await user.type(screen.getByRole('textbox', { name: /customer name/i }), 'Rahim')
    await user.click(screen.getByRole('button', { name: /save bill/i }))
    expect(await screen.findByText(/saved on this device/i)).toBeInTheDocument()
    expect(listLocalBills()).toHaveLength(1)
    expect(listLocalBills()[0]).toMatchObject({ subtotalPaisa: 1000, discountPercent: 5, discountAmountPaisa: 50, finalAmountPaisa: 950, customerName: 'Rahim' })
    expect(screen.queryAllByTestId('bill-row')).toHaveLength(0) // calculator reset

    await user.click(screen.getAllByRole('link', { name: /bills/i })[0])
    expect(await screen.findAllByTestId('saved-bill')).toHaveLength(1)
    expect(screen.getByText('৳9.50')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'nobody')
    expect(screen.queryAllByTestId('saved-bill')).toHaveLength(0)
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'rahim')
    expect(screen.getAllByTestId('saved-bill')).toHaveLength(1)
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0])
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryAllByTestId('saved-bill')).toHaveLength(0))
    expect(listLocalBills()).toHaveLength(0)
  })

  it('finds a real catalogue medicine, flags its dated price and bills it', async () => {
    const { user } = renderApp()
    await user.type(screen.getByRole('searchbox', { name: /search medicine/i }), 'napa tablet 500mg')
    const add = await screen.findByRole('button', { name: 'Add Napa 500mg' }, { timeout: 3000 })
    expect(screen.getByText(/medicinedb dataset/i)).toBeInTheDocument()
    expect(screen.getAllByText('Price may be outdated').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('per10')[0]).toHaveTextContent('10 tablets: ৳8.00')
    await user.click(add)
    // Tablets are sold by 10 by default: ৳400 per 500 → ৳8.00 for 10.
    expect(grandTotal()).toBe('৳8.00')
    expect(within(screen.getByTestId('bill-row')).getByText('Dataset 2021')).toBeInTheDocument()
  })

  it('switches a row between 1/10/20/30/40/50 tablets and the whole pack', async () => {
    const { user } = renderApp()
    await user.type(screen.getByRole('searchbox', { name: /search medicine/i }), 'napa tablet 500mg')
    await user.click(await screen.findByRole('button', { name: 'Add Napa 500mg' }, { timeout: 3000 }))
    const select = screen.getByRole('combobox', { name: 'Sell as Napa 500mg' })
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      "Whole pack (500 tablets) · ৳400.00", '1 tablet · ৳0.80', '10 tablets · ৳8.00', '20 tablets · ৳16.00',
      '30 tablets · ৳24.00', '40 tablets · ৳32.00', '50 tablets · ৳40.00',
    ])
    await user.selectOptions(select, '30')
    expect(grandTotal()).toBe('৳24.00')
    await user.click(screen.getByRole('button', { name: 'Increase Napa 500mg' }))
    expect(grandTotal()).toBe('৳48.00') // 2 × 30 tablets
    await user.selectOptions(select, 'pack')
    expect(grandTotal()).toBe('৳800.00') // 2 whole packs
    // Editing the price of "10 tablets" keeps the pack price consistent
    await user.selectOptions(select, '10')
    await user.click(screen.getByRole('button', { name: 'Edit Napa 500mg' }))
    const price = within(screen.getByRole('dialog')).getByLabelText(/price for: 10 tablets/i)
    await user.clear(price)
    await user.type(price, '10')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }))
    expect(grandTotal()).toBe('৳20.00') // 2 × ৳10
    await user.selectOptions(select, 'pack')
    expect(grandTotal()).toBe('৳1,000.00') // pack price now ৳500 (৳10 per 10 × 50)
  })

  it('undoes a removed medicine and a cleared bill', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await addDemo(user, 'democet', /add democet 10 mg/i)
    await user.click(screen.getByRole('button', { name: 'Delete DemoPara 500 mg' }))
    expect(screen.getAllByTestId('bill-row')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getAllByTestId('bill-row')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: /clear bill/i }))
    expect(screen.queryAllByTestId('bill-row')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getAllByTestId('bill-row')).toHaveLength(2)
    expect(grandTotal()).toBe('৳35.00')
  })

  it('undo never discards medicines added after the removal', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await addDemo(user, 'democet', /add democet 10 mg/i)
    await user.click(screen.getByRole('button', { name: 'Delete DemoPara 500 mg' }))
    await addDemo(user, 'demoome', /add demoome 20 mg/i)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    const names = () => screen.getAllByTestId('bill-row').map((r) => r.querySelector('p')?.textContent)
    expect(names()).toEqual(['DemoPara', 'DemoCet', 'DemoOme']) // back in its old place, DemoOme kept
    await user.click(screen.getByRole('button', { name: /clear bill/i }))
    await addDemo(user, 'demoazi', /add demoazi 500 mg/i)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(names()).toEqual(['DemoPara', 'DemoCet', 'DemoOme', 'DemoAzi'])
  })

  it('save & print saves first, so the receipt has the invoice number; unsaved prints say DRAFT', async () => {
    const { user } = renderApp()
    window.print = () => {}
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await user.click(screen.getByRole('button', { name: /^print$/i }))
    expect(await screen.findByTestId('draft-banner')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /save & print/i }))
    expect(await screen.findByText(/saved on this device · D-0001/i)).toBeInTheDocument()
    await waitFor(() => expect(document.getElementById('print-root')?.textContent).toMatch(/Invoice D-0001/))
    expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument()
    expect(listLocalBills()[0]).toMatchObject({ invoiceNo: 1, invoiceSeries: 'D' })
  })

  it('blocks print and PDF while the discount is invalid', async () => {
    const { user } = renderApp()
    await addDemo(user, 'demopara', /add demopara 500 mg/i)
    await user.type(screen.getByTestId('discount-input'), '150')
    expect(screen.getByRole('button', { name: /^print$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^pdf$/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /save & print/i })).toBeDisabled()
  })

  it('renders in Bangla with Bangla digits', async () => {
    const { user } = renderApp('/', 'bn')
    expect(screen.getByText('বর্তমান বিল')).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), 'demopara')
    await user.click(await screen.findByRole('button', { name: /যোগ করুন DemoPara 500 mg/ }))
    expect(finalAmount()).toBe('৳১০.০০')
  })
})
