// Copyright (c) 2026 Celal Burak Süzmetaş. All rights reserved except as expressly granted in LICENSE.
// Timetable offsets are relative to midnight in İzmir, including on devices abroad.
export const DAY = 86400000;
const timeZone='Europe/Istanbul';
const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone});
const timeFormat=new Intl.DateTimeFormat('en-GB',{timeZone,timeStyle:'medium',hourCycle:'h23'});

export const today=(date=new Date())=>dateFormat.format(date);
export const nowMs=(date=new Date())=>clockMs(timeFormat.format(date));

export function clockMs(value) {
  const [hour, minute, second = 0] = value.split(':').map(Number);
  return (hour * 3600 + minute * 60 + second) * 1000;
}
