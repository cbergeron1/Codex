import artifactSource from "./artifacts.json";
import artifactAdditions from "./artifact-additions.json";
import collectionSource from "./collections.json";
import collectionUpdates from "./collection-updates.json";
import materials from "./materials.json";

const artifacts = [...artifactSource, ...artifactAdditions];
const collections = collectionSource.map((collection) => {
  const updatedArtifacts = collectionUpdates[collection.name as keyof typeof collectionUpdates];
  return updatedArtifacts ? { ...collection, artifacts: updatedArtifacts } : collection;
});

export const archaeologyData = {
  artifacts,
  collections,
  materials,
} as const;
