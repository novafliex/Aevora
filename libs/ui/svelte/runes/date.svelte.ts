import moment from "moment";
import { createSubscriber } from "svelte/reactivity";

const momentJsLangMap: Record<string, string> = { no: "nb" };

let _dateLang = $state("en");
let _dateFormat = $state("ddd D MMM, hh:mm A");

function createClock(period: number) {
  return createSubscriber((update) => {
    // Align every tick to wall time so separate monitors do not drift apart.
    function schedule() {
      return setTimeout(tick, period - (Date.now() % period));
    }

    function tick() {
      update();
      timer = schedule();
    }

    let timer = schedule();
    return () => clearTimeout(timer);
  });
}

const trackSecond = createClock(1000);
const trackMinute = createClock(60000);

const _date = $derived.by(() => {
  if (_dateFormat.includes("ss")) trackSecond();
  else trackMinute();
  return Date.now();
});

const _formatedDate = $derived.by(() => {
  const lang = momentJsLangMap[_dateLang] || _dateLang.toLowerCase();

  return moment(_date).locale(lang).format(_dateFormat);
});

class DateState {
  get date() {
    return _date;
  }

  get formatedDate() {
    return _formatedDate;
  }

  setFormat(format: string) {
    _dateFormat = format;
  }

  setLang(lang: string) {
    _dateLang = lang;
  }
}

export const dateState = new DateState();
