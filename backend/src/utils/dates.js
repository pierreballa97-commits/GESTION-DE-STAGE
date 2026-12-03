const nowIso = () => new Date().toISOString();
const inMinutes = (m) => new Date(Date.now() + m * 60000).toISOString();
const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString();
const isPast = (iso) => !iso || new Date(iso).getTime() < Date.now();
module.exports = { nowIso, inMinutes, inDays, isPast };
