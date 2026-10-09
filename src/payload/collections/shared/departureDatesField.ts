import type { Field } from 'payload'

// Multiple calendar dates per destination/trip — shown in the /calendar page
// and offered as a choice in the booking drawer. If empty, the main
// startDate/endDate fields are used as the single date.
export const departureDatesField: Field = {
  name: 'departureDates',
  type: 'array',
  label: 'Дати в календара',
  admin: {
    description:
      'Една или няколко дати за тази дестинация/пътуване — показват се в Календара и клиентът избира измежду тях при резервация. Ако е празно, се използва основната начална дата.',
  },
  fields: [
    {
      name: 'startDate',
      type: 'date',
      required: true,
      label: 'Начало',
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
    {
      name: 'endDate',
      type: 'date',
      label: 'Край',
      admin: { date: { pickerAppearance: 'dayOnly' }, description: 'Само ако е многодневно' },
    },
  ],
}