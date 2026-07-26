import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, "..", "src", "data");

function readJson(fileName) {
  return JSON.parse(fs.readFileSync(path.join(dataDir, fileName), "utf8"));
}

function fail(message) {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

const sourceArtifacts = readJson("artifacts.json");
const artifactAdditions = readJson("artifact-additions.json");
const sourceCollections = readJson("collections.json");
const collectionUpdates = readJson("collection-updates.json");
const artifacts = [...sourceArtifacts, ...artifactAdditions];
const collections = sourceCollections.map((collection) => ({
  ...collection,
  artifacts: collectionUpdates[collection.name] ?? collection.artifacts,
}));

assert(Array.isArray(artifacts), "Artifact data must be an array.");
assert(Array.isArray(collections), "Collection data must be an array.");
assert(artifacts.length === 231, `Expected 231 artifact records, found ${artifacts.length}.`);
assert(collections.length === 79, `Expected 79 collection records, found ${collections.length}.`);

const artifactNames = new Set();
const artifactIds = new Set();
for (const artifact of artifacts) {
  assert(artifact && typeof artifact === "object", "Artifact entries must be objects.");
  assert(typeof artifact.name === "string" && artifact.name.length > 0, "Every artifact needs a name.");
  assert(!artifactNames.has(artifact.name), `Duplicate artifact name: ${artifact.name}`);
  artifactNames.add(artifact.name);
  if (artifact.id !== undefined) {
    assert(Number.isInteger(artifact.id), `Artifact id must be an integer: ${artifact.name}`);
    assert(!artifactIds.has(artifact.id), `Duplicate artifact id: ${artifact.id}`);
    artifactIds.add(artifact.id);
  }
  assert(artifact.materials && typeof artifact.materials === "object", `Missing materials: ${artifact.name}`);
  for (const [material, quantity] of Object.entries(artifact.materials)) {
    assert(typeof material === "string" && material.length > 0, `Invalid material name on ${artifact.name}`);
    assert(Number.isFinite(quantity) && quantity > 0, `Invalid material quantity on ${artifact.name}: ${material}`);
  }
  assert(Number.isFinite(artifact.xp) && artifact.xp > 0, `Invalid XP on ${artifact.name}`);
}

const collectionNames = new Set();
const referencedArtifactNames = new Set();
for (const collection of collections) {
  assert(collection && typeof collection === "object", "Collection entries must be objects.");
  assert(typeof collection.name === "string" && collection.name.length > 0, "Every collection needs a name.");
  assert(!collectionNames.has(collection.name), `Duplicate collection name: ${collection.name}`);
  collectionNames.add(collection.name);
  assert(Array.isArray(collection.artifacts) && collection.artifacts.length > 0, `Collection has no artifacts: ${collection.name}`);
  const collectionArtifactNames = new Set();
  for (const artifactName of collection.artifacts) {
    assert(typeof artifactName === "string" && artifactName.length > 0, `Invalid artifact name in ${collection.name}`);
    assert(!collectionArtifactNames.has(artifactName), `Duplicate artifact in ${collection.name}: ${artifactName}`);
    assert(artifactNames.has(artifactName), `Unknown artifact in ${collection.name}: ${artifactName}`);
    collectionArtifactNames.add(artifactName);
    referencedArtifactNames.add(artifactName);
  }
}

const requiredArtifacts = ["Amphora", "Kilaya", "Manacles", "Pasaha", "Trishula", "Vazara"];
for (const artifactName of requiredArtifacts) {
  assert(artifactNames.has(artifactName), `Verified artifact is missing: ${artifactName}`);
}

const expectedUpdatedCollections = {
  "Dragonkin I": ["Pasaha", "Ritual bell", "Kilaya", "Vazara", "Death mask", "Dragonkin calendar", "Dragonkin staff"],
  "Museum - Dragonkin I": ["Pasaha", "Ritual bell", "Kilaya", "Vazara", "Death mask", "Dragonkin calendar", "Dragonkin staff"],
  "Saradominist III": ["Dominarian device", "Fishing trident", "Amphora", "Rod of Asclepius", "Kopis dagger", "Xiphos short sword"],
  "Museum - Saradominist III": ["Dominarian device", "Fishing trident", "Amphora", "Rod of Asclepius", "Kopis dagger", "Xiphos short sword"],
  "Zamorakian II": ["Branding iron", "Manacles", "'The Lake of Fire' painting", "'Lust' metal sculpture", "Chaos star", "Spiked dog collar", "Larupia trophy", "Lion trophy", "She-wolf trophy"],
  "Museum - Zamorakian II": ["Branding iron", "Manacles", "'The Lake of Fire' painting", "'Lust' metal sculpture", "Chaos star", "Spiked dog collar", "Larupia trophy", "Lion trophy", "She-wolf trophy"],
  "Zamorakian III": ["'Torment' metal sculpture", "'Pandemonium' tapestry", "Hellfire haladie", "Hellfire katar", "Hellfire zaghnal", "'Possession' metal sculpture", "Trishula", "Tsutsaroth piercing"],
  "Museum - Zamorakian III": ["'Torment' metal sculpture", "'Pandemonium' tapestry", "Hellfire haladie", "Hellfire katar", "Hellfire zaghnal", "'Possession' metal sculpture", "Trishula", "Tsutsaroth piercing"],
};

for (const [collectionName, expectedArtifacts] of Object.entries(expectedUpdatedCollections)) {
  const collection = collections.find(({ name }) => name === collectionName);
  assert(collection, `Verified collection is missing: ${collectionName}`);
  assert(JSON.stringify(collection.artifacts) === JSON.stringify(expectedArtifacts), `Unexpected artifacts in ${collectionName}`);
}

assert(referencedArtifactNames.size === 223, `Expected 223 distinct collection artifacts, found ${referencedArtifactNames.size}.`);
assert(artifacts.filter(({ name }) => !referencedArtifactNames.has(name)).length === 8, "Unexpected number of non-collection artifact records.");

console.log(`Archaeology data verified: ${artifacts.length} artifacts, ${collections.length} collections, ${referencedArtifactNames.size} collection artifacts.`);
