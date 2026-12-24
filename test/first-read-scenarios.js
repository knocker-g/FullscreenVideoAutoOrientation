// Events that arrive while the first storage read is pending. They are run against both
// the controller and the built bundle: no lock or unlock may happen before the read ends,
// and an old result, or a failure, must not replace what the notifications said.
const LOCKED = ["lock landscape"];

/** `run` receives { enter, exit, notify(oldValue, newValue) }; `enter` reuses one element. */
export const FIRST_READ_SCENARIOS = [
  {
    name: "enter, then the default is stored",
    run({ enter, notify }) {
      enter();
      notify(undefined, true);
    },
    stored: {},
    expected: LOCKED,
  },
  {
    name: "enter, then off",
    run({ enter, notify }) {
      enter();
      notify(true, false);
    },
    stored: { enabled: true },
    expected: [],
  },
  {
    name: "on, then enter",
    run({ enter, notify }) {
      notify(false, true);
      enter();
    },
    stored: { enabled: false },
    expected: LOCKED,
  },
  {
    name: "enter, then off and on",
    run({ enter, notify }) {
      enter();
      notify(true, false);
      notify(false, true);
    },
    stored: { enabled: true },
    expected: [],
  },
  {
    name: "off, then enter, then on",
    run({ enter, notify }) {
      notify(true, false);
      enter();
      notify(false, true);
    },
    stored: { enabled: true },
    expected: [],
  },
  {
    name: "enter, off and on, then re-enter",
    run({ enter, exit, notify }) {
      enter();
      notify(true, false);
      notify(false, true);
      exit();
      enter();
    },
    stored: { enabled: true },
    expected: LOCKED,
  },
  {
    name: "on, then enter and exit",
    run({ enter, exit, notify }) {
      notify(false, true);
      enter();
      exit();
    },
    stored: { enabled: false },
    expected: [],
  },
  {
    name: "on, then enter, exit and re-enter",
    run({ enter, exit, notify }) {
      notify(false, true);
      enter();
      exit();
      enter();
    },
    stored: { enabled: false },
    expected: LOCKED,
  },
];
