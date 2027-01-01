/**
 * Small checks shared by the modules that read saved (untrusted) data.
 */

/**
 * @param {*} value
 * @returns {boolean} true for an object that is not null and not an array
 */
export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {*} value     what was stored
 * @param {string[]} allowed the ids that may appear
 * @returns {string[]} the distinct entries of `value` that are in `allowed`, in the order of `allowed`; [] unless
 *   `value` is an array
 */
export function cleanIds(value, allowed) {
  return Array.isArray(value) ? allowed.filter((id) => value.includes(id)) : [];
}
