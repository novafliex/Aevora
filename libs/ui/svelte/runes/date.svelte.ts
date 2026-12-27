import moment from "moment";
import { AlignedTicker } from "./alignedTicker.ts";

const momentJsLangMap: Record<string, string> = { no: "nb" };

let _date = $state(Date.now());

let _dateLang = $state("en");
let _dateFormat = $state("ddd D MMM, hh:mm A");

const updatesEverySecond = $derived(_dateFormat.includes("ss"));

let active = $state(false);
let consumers = 0;
const ticker = new AlignedTicker({
  now: Date.now,
  schedule: (callback, delay) => setTimeout(callback, delay),
  clear: (handle) => clearTimeout(handle),
}, (time) => { _date = time; });

$effect.root(() => {
  $effect(() => {
    if (!active) return;
    ticker.start(updatesEverySecond ? 1000 : 60_000);
    return () => ticker.stop();
  });
});

const _formatedDate = $derived.by(() => {
  const lang = momentJsLangMap[_dateLang] || _dateLang.toLowerCase();

  return moment(_date).locale(lang).format(_dateFormat);
});

class DateState {
  retain(): () => void {
    if (++consumers === 1) active = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--consumers === 0) {
        active = false;
        ticker.stop();
      }
    };
  }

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
