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
    {
      name: 'spotsRemaining',
      type: 'number',
      label: 'Свободни места за тази дата',
      admin: {
        description:
          'Свободни места само за тази дата. Ако е попълнено, наличността се води по тази дата независимо от общата; оставете празно, за да се използва общата наличност на дестинацията/пътуването.',
      },
    },
    {
      name: 'earlyBirdUntil',
      type: 'date',
      label: 'Ранни резервации – до (за тази дата)',
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description:
          'Краен срок за ранно записване само за тази дата. Ако е попълнено, цената за ранно записване за тази дата важи до този срок независимо от общия; оставете празно, за да се използва общият срок.',
      },
    },
    {
      name: 'earlyBirdSpots',
      type: 'number',
      label: 'Ранни резервации – общо места за тази дата',
      admin: {
        description:
          'Квотата места на ранна резервация за тази дата. Използва се, за да не може остатъкът да надхвърли квотата и за да може статистиката да го провери. Оставете празно, ако датата ползва общата квота на дестинацията/пътуването.',
      },
    },
    {
      name: 'earlyBirdSpotsRemaining',
      type: 'number',
      label: 'Ранни резервации – оставащи за тази дата',
      admin: {
        description:
          'Оставащи места на ранна резервация само за тази дата. Ако е попълнено, броят се води по тази дата независимо от общия брой на дестинацията/пътуването; оставете празно, за да се използва общият брой.',
      },
    },
  ],
}