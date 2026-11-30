export const MAX_TYPES = 100;

export const DEFAULT_GLOBAL = Object.freeze({
  T: 5,
  Tmax: 54,
  R0: 1,
  Alpha: 0.3,
  kRadR: 0.6,
});

export function defaultType(count) {
  return { LS0: 0.98 / count, Bl0: 0.02 / count, kNatL: 0.1, kRadLS: 0.4, kRadBl: 0.05, w: 1 };
}

const SIZE = 4;
const identity = Array.from({ length: SIZE ** 2 }, (_, i) => Number(i % (SIZE + 1) === 0));

function multiply(a, b) {
  const product = Array(SIZE ** 2).fill(0);
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      for (let k = 0; k < SIZE; k++) {
        product[row * SIZE + col] += a[row * SIZE + k] * b[k * SIZE + col];
      }
    }
  }
  return product;
}

// Both irradiation segments have constant coefficients. Scale the step matrix
// before expanding its exponential, then square back to the full time step.
function propagator(matrix, dt) {
  let norm = 0;
  for (let row = 0; row < SIZE; row++) {
    let rowSum = 0;
    for (let col = 0; col < SIZE; col++) rowSum += Math.abs(matrix[row * SIZE + col]);
    norm = Math.max(norm, rowSum);
  }
  const squares = Math.max(0, Math.ceil(Math.log2(norm * dt / 0.5)));
  const scaled = matrix.map(value => value * (dt / 2 ** squares));
  let term = identity;
  let result = identity;
  for (let order = 1; order <= 16; order++) {
    term = multiply(term, scaled).map(value => value / order);
    result = result.map((value, i) => value + term[i]);
  }
  for (let i = 0; i < squares; i++) result = multiply(result, result);
  return result;
}

function advance(matrix, state) {
  return state.map((_, row) => {
    let value = 0;
    for (let col = 0; col < SIZE; col++) value += matrix[row * SIZE + col] * state[col];
    return value;
  });
}

function simulateType(global, type, times) {
  const { T, Tmax, kRadR, Alpha } = global;
  const { LS0, Bl0, kNatL, kRadLS, kRadBl, w } = type;
  const m = (kNatL + w) * Bl0 / LS0;

  // Use R/R0 as the renewal state. This cancels the 1/R0 in r * R.
  // The fourth coordinate, fixed at 1, carries the inhomogeneous term.
  const matrix = (radiation) => [
    -kRadR * radiation, 0, 0, kRadR * (1 - Alpha) * radiation,
    kNatL * (LS0 + Bl0), -kRadLS * radiation - kNatL - m, w, 0,
    0, m, -kRadBl * radiation - kNatL - w, 0,
    0, 0, 0, 0,
  ];
  const irradiationMatrix = matrix(1);
  const recoveryMatrix = matrix(0);
  const step = Tmax / 499;
  const irradiationStep = propagator(irradiationMatrix, step);
  const recoveryStep = propagator(recoveryMatrix, step);
  const lymph = [LS0];
  const blood = [Bl0];
  let state = [1, LS0, Bl0, 1];

  for (let i = 1; i < times.length; i++) {
    const dt = times[i] - times[i - 1];
    const irradiated = times[i] <= T;
    const fullStep = Math.abs(dt - step) < step * 1e-10;
    const matrix = irradiated ? irradiationMatrix : recoveryMatrix;
    const stepMatrix = irradiated ? irradiationStep : recoveryStep;
    state = advance(fullStep ? stepMatrix : propagator(matrix, dt), state);
    lymph.push(state[1]);
    blood.push(state[2]);
  }

  return { lymph, blood };
}

export function simulate(global, types) {
  const { T, Tmax, R0, Alpha, kRadR } = global;
  const times = Array.from({ length: 500 }, (_, i) => i / 499 * Tmax);
  const boundary = times.findIndex(time => time > T);
  if (boundary > 0 && times[boundary - 1] !== T) times.splice(boundary, 0, T);

  const renewal = times.map(time => R0 * ((1 - Alpha) + Alpha * Math.exp(-kRadR * Math.min(time, T))));
  const populations = types.map(type => simulateType(global, type, times));
  const combined = {
    lymph: times.map((_, i) => populations.reduce((sum, pop) => sum + pop.lymph[i], 0)),
    blood: times.map((_, i) => populations.reduce((sum, pop) => sum + pop.blood[i], 0)),
  };

  return { times, renewal, populations, combined };
}

export function normalize(values) {
  const baseline = values[0];
  return baseline === 0 ? null : values.map(value => value / baseline);
}
