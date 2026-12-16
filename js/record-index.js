const requests = new Map();

export function loadRecordIndex(radius) {
  if (!requests.has(radius)) {
    requests.set(radius, d3.json("./data/record_index_" + radius + ".json").catch(error => {
      requests.delete(radius);
      throw error;
    }));
  }
  return requests.get(radius);
}
