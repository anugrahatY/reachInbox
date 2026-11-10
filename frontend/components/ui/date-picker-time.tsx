"use client"

import { useMemo, useState } from "react"
import { Popover } from "@base-ui/react/popover"
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

type DatePickerTimeProps = {
  id: string
  value: string
  onChange: (value: string) => void
}

const weekdayLabels = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
const monthFormatter = new Intl.DateTimeFormat(undefined, { month: "long" })
const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })

function getLocalDate(value: string) {
  const datePart = value.split("T")[0]
  if (!datePart) return undefined
  const [year, month, day] = datePart.split("-").map(Number)
  if (!year || !month || !day) return undefined
  return new Date(year, month - 1, day)
}

function getLocalTime(value: string) {
  const time = value.split("T")[1]
  if (!time) return "10:30:00"
  return time.length === 5 ? `${time}:00` : time
}

function formatLocalDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function DatePickerTime({ id, value, onChange }: DatePickerTimeProps) {
  const [open, setOpen] = useState(false)
  const selectedDate = getLocalDate(value)
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const initial = selectedDate ?? new Date()
    return new Date(initial.getFullYear(), initial.getMonth(), 1)
  })
  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear()
    const minYear = Math.min(currentYear - 1, visibleMonth.getFullYear())
    const maxYear = Math.max(currentYear + 5, visibleMonth.getFullYear())
    return Array.from({ length: maxYear - minYear + 1 }, (_, index) => minYear + index)
  }, [visibleMonth])

  const firstWeekday = (new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay() + 6) % 7
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate()
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7
  const calendarDays = Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstWeekday + 1
    return day > 0 && day <= daysInMonth ? new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day) : null
  })

  function updateDate(date: Date) {
    onChange(`${formatLocalDate(date)}T${getLocalTime(value)}`)
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    setOpen(false)
  }

  return (
    <FieldGroup className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
      <Field>
        <FieldLabel htmlFor={`${id}-date`}>Date</FieldLabel>
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger
            id={`${id}-date`}
            type="button"
            render={<Button variant="outline" className="w-full justify-between font-normal"><span>{selectedDate ? dateFormatter.format(selectedDate) : "Select date"}</span><CaretDownIcon aria-hidden="true" data-icon="inline-end" /></Button>}
            aria-label="Choose start date"
          />
          <Popover.Portal>
            <Popover.Positioner sideOffset={6} align="start" className="z-[60]">
              <Popover.Popup className="w-72 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg outline-none">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Previous month" onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
                    <CaretLeftIcon aria-hidden="true" />
                  </Button>
                  <div className="flex gap-2">
                    <select aria-label="Month" className="h-8 rounded-md border bg-background px-2 text-sm" value={visibleMonth.getMonth()} onChange={(event) => setVisibleMonth((month) => new Date(month.getFullYear(), Number(event.target.value), 1))}>
                      {Array.from({ length: 12 }, (_, month) => <option key={month} value={month}>{monthFormatter.format(new Date(2020, month, 1))}</option>)}
                    </select>
                    <select aria-label="Year" className="h-8 rounded-md border bg-background px-2 text-sm" value={visibleMonth.getFullYear()} onChange={(event) => setVisibleMonth((month) => new Date(Number(event.target.value), month.getMonth(), 1))}>
                      {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
                    </select>
                  </div>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label="Next month" onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                    <CaretRightIcon aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
                  {weekdayLabels.map((day) => <span key={day} className="py-2" aria-hidden="true">{day}</span>)}
                  {calendarDays.map((date, index) => {
                    const isSelected = date !== null && selectedDate !== undefined && date.getTime() === selectedDate.getTime()
                    return date ? (
                      <button key={date.toISOString()} type="button" aria-label={dateFormatter.format(date)} aria-pressed={isSelected} onClick={() => updateDate(date)} className={`mx-auto grid size-9 place-items-center rounded-md text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isSelected ? "bg-primary text-primary-foreground hover:bg-primary" : ""}`}>
                        {date.getDate()}
                      </button>
                    ) : <span key={`blank-${index}`} aria-hidden="true" />
                  })}
                </div>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-time`}>Time</FieldLabel>
        <Input id={`${id}-time`} type="time" step="1" value={getLocalTime(value)} onChange={(event) => {
          const date = selectedDate ?? new Date()
          onChange(`${formatLocalDate(date)}T${event.target.value}`)
        }} required />
      </Field>
    </FieldGroup>
  )
}
