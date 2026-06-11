const unavailable = new Proxy(
  function unavailableOptionalModule() {},
  {
    construct() {
      return unavailable;
    },
    get(_target, prop) {
      if (prop === "__esModule") return true;
      if (prop === "default") return unavailable;
      return unavailable;
    },
    apply() {
      return unavailable;
    },
  }
);

module.exports = unavailable;

