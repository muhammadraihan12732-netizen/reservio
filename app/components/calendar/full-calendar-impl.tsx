import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import timeGridPlugin from "@fullcalendar/timegrid";
import FullCalendar from "@fullcalendar/react";
import type { EventSourceFunc } from "@fullcalendar/core";
import { toast } from "sonner";
import type { CalendarEventDTO } from "~/types";

export default function FullCalendarImpl({ timezone, loadEvents, onOpen }: { timezone: string; loadEvents: (from: string, to: string) => Promise<CalendarEventDTO[]>; onOpen: (url: string) => void }) {
  const events: EventSourceFunc = (info, success, failure) => {
    loadEvents(info.start.toISOString(), info.end.toISOString())
      .then((list) => success(list))
      .catch((e: Error) => { toast.error(e.message); failure(e); });
  };
  return (
    <FullCalendar
      plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
      initialView={typeof window !== "undefined" && window.innerWidth < 640 ? "listWeek" : "timeGridWeek"}
      timeZone={timezone}
      locale="id"
      firstDay={1}
      height="auto"
      contentHeight={640}
      nowIndicator
      slotMinTime="06:00:00"
      slotMaxTime="23:00:00"
      allDaySlot={false}
      expandRows
      navLinks
      headerToolbar={{ left: "prev,next today", center: "title", right: "dayGridMonth,timeGridWeek,timeGridDay,listWeek" }}
      buttonText={{ today: "Hari ini", month: "Bulan", week: "Minggu", day: "Hari", list: "Agenda" }}
      noEventsText="Tidak ada jadwal"
      slotLabelFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
      eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
      events={events}
      eventClick={(arg) => {
        if (arg.event.url) { arg.jsEvent.preventDefault(); onOpen(arg.event.url); }
      }}
      eventDidMount={(arg) => {
        const status = arg.event.extendedProps.status as string | undefined;
        arg.el.title = `${arg.event.title}${status ? ` — ${status}` : ""}`;
      }}
    />
  );
}
