"use client";

import { Fragment, useState, useEffect, useRef, type ReactNode } from "react";
import { archaeologyData } from "../data";

type Artifact = {
  id?: number;
  name: string;
  materials: Record<string, number>;
  xp?: number;
};

type CollectionReward = {
  name: string;
  quantity: number;
};

type Collection = {
  name: string;
  artifacts: string[];
  collector?: string;
  rewards?: CollectionReward[];
};

type SearchResult =
  | { type: "artifact"; item: Artifact }
  | { type: "collection"; item: Collection };

type SelectedArtifact = {
  id: string;
  artifact: Artifact;
  quantity: number | "";
};

type SelectedCollection = {
  id: string;
  collection: Collection;
  quantity: number | "";
};

type ExtractedLocation = {
  excavationSite: string;
  excavationUrl?: string;
  digSite?: string;
  requirements?: string[];
  instances: number;
};

const STORAGE_VERSION = 1;
const MAX_QUANTITY = 1_000_000;
const MAX_SELECTED_ITEMS = 256;
const MAX_TRACKED_ENTRIES = 256;
const MAX_ID_LENGTH = 128;
const MAX_STORAGE_VALUE_LENGTH = 1_000_000;
const MAX_REQUIREMENT_LENGTH = 20_000;
const MAX_ATTRIBUTE_LENGTH = 512;
const MAX_SEARCH_LENGTH = 200;
const WIKI_ORIGIN = "https://runescape.wiki";
const WIKI_HOST = "runescape.wiki";
const canonicalArtifacts = archaeologyData.artifacts as unknown as Artifact[];
const canonicalCollections = archaeologyData.collections as unknown as Collection[];
const canonicalArtifactMap = new Map(canonicalArtifacts.map((artifact) => [artifact.name, artifact]));
const canonicalArtifactNames = new Set(canonicalArtifacts.map((artifact) => artifact.name));
const canonicalCollectionMap = new Map(canonicalCollections.map((collection) => [collection.name, collection]));
const canonicalMaterialNames = new Set(
  (archaeologyData.materials as unknown as Array<{ name: string }>).map((material) => material.name),
);

function normalizeSearchQuery(value: string): string {
  return value.toLowerCase().replace(/\s*\(damaged\)\s*$/, "").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x([0-9a-f]+)|([0-9]+));/gi,
    (entity, hexadecimal, decimal) => {
      if (entity.toLowerCase() === "&amp;") return "&";
      if (entity.toLowerCase() === "&lt;") return "<";
      if (entity.toLowerCase() === "&gt;") return ">";
      if (entity.toLowerCase() === "&quot;") return '"';
      if (entity.toLowerCase() === "&apos;") return "'";
      if (entity.toLowerCase() === "&nbsp;") return "\u00a0";
      const codePoint = hexadecimal ? Number.parseInt(hexadecimal, 16) : Number.parseInt(decimal, 10);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity;
    },
  );
}

function safeWikiExternalUrl(value: unknown, requiredPathPrefix?: string): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_ATTRIBUTE_LENGTH) return null;
  try {
    const parsed = new URL(value, WIKI_ORIGIN);
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== WIKI_HOST ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.port !== ""
    ) return null;
    if (requiredPathPrefix && !parsed.pathname.startsWith(requiredPathPrefix)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function safeAttributeMap(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/g;
  for (const match of source.matchAll(pattern)) {
    attributes.set(match[1].toLowerCase(), decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? ""));
  }
  return attributes;
}

function safeDimension(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 512 ? parsed : undefined;
}

function renderSafeRequirement(value: string): ReactNode[] {
  if (value.length > MAX_REQUIREMENT_LENGTH) return [];

  const nodes: ReactNode[] = [];
  const tagPattern = /<!--[\s\S]*?-->|<\/?([A-Za-z][\w:-]*)([^>]*)>/g;
  let activeHref: string | null = null;
  let lastIndex = 0;
  let nodeIndex = 0;

  const pushText = (text: string) => {
    const decoded = decodeHtmlEntities(text);
    if (!decoded) return;
    const key = "requirement-" + nodeIndex++;
    nodes.push(activeHref ? (
      <a key={key} href={activeHref} target="_blank" rel="noopener noreferrer">{decoded}</a>
    ) : (
      <Fragment key={key}>{decoded}</Fragment>
    ));
  };

  for (const match of value.matchAll(tagPattern)) {
    pushText(value.slice(lastIndex, match.index ?? 0));
    const tag = match[1]?.toLowerCase();
    const token = match[0];
    const attributes = safeAttributeMap(match[2] ?? "");

    if (token.startsWith("</")) {
      if (tag === "a") activeHref = null;
    } else if (tag === "a") {
      activeHref = safeWikiExternalUrl(attributes.get("href"), "/w/");
    } else if (tag === "img") {
      const src = safeWikiExternalUrl(attributes.get("src"), "/images/");
      if (src) {
        const image = (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={"requirement-" + nodeIndex++}
            src={src}
            alt={attributes.get("alt")?.slice(0, MAX_ATTRIBUTE_LENGTH) ?? ""}
            width={safeDimension(attributes.get("width"))}
            height={safeDimension(attributes.get("height"))}
          />
        );
        nodes.push(activeHref ? (
          <a key={"requirement-link-" + nodeIndex++} href={activeHref} target="_blank" rel="noopener noreferrer">{image}</a>
        ) : image);
      } else if (attributes.get("alt")) {
        pushText(attributes.get("alt") ?? "");
      }
    } else if (tag === "br") {
      nodes.push(<br key={"requirement-" + nodeIndex++} />);
    }
    lastIndex = (match.index ?? 0) + token.length;
  }
  pushText(value.slice(lastIndex));
  return nodes;
}
function normalizeStoredQuantity(value: unknown): number | "" | null {
  if (value === "") return "";
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > MAX_QUANTITY) return null;
  return value;
}

function validateSelectedArtifacts(value: unknown): SelectedArtifact[] | null {
  if (!Array.isArray(value)) return null;
  const selected: SelectedArtifact[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const entry of value.slice(0, MAX_SELECTED_ITEMS)) {
    if (!isRecord(entry) || typeof entry.id !== "string" || entry.id.length === 0 || entry.id.length > MAX_ID_LENGTH) continue;
    const rawArtifact = isRecord(entry.artifact) ? entry.artifact : null;
    const name = rawArtifact && typeof rawArtifact.name === "string" ? rawArtifact.name : null;
    const artifact = name ? canonicalArtifactMap.get(name) : undefined;
    const quantity = normalizeStoredQuantity(entry.quantity);
    if (!artifact || quantity === null || ids.has(entry.id) || names.has(artifact.name)) continue;
    ids.add(entry.id);
    names.add(artifact.name);
    selected.push({ id: entry.id, artifact, quantity });
  }
  return selected;
}

function validateSelectedCollections(value: unknown): SelectedCollection[] | null {
  if (!Array.isArray(value)) return null;
  const selected: SelectedCollection[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const entry of value.slice(0, MAX_SELECTED_ITEMS)) {
    if (!isRecord(entry) || typeof entry.id !== "string" || entry.id.length === 0 || entry.id.length > MAX_ID_LENGTH) continue;
    const rawCollection = isRecord(entry.collection) ? entry.collection : null;
    const name = rawCollection && typeof rawCollection.name === "string" ? rawCollection.name : null;
    const collection = name ? canonicalCollectionMap.get(name) : undefined;
    const quantity = normalizeStoredQuantity(entry.quantity);
    if (!collection || quantity === null || ids.has(entry.id) || names.has(collection.name)) continue;
    ids.add(entry.id);
    names.add(collection.name);
    selected.push({ id: entry.id, collection, quantity });
  }
  return selected;
}

function validateQuantityMap(value: unknown, allowedNames: Set<string>): Record<string, number | ""> | null {
  if (!isRecord(value)) return null;
  const validated: Record<string, number | ""> = {};
  for (const [name, rawQuantity] of Object.entries(value).slice(0, MAX_TRACKED_ENTRIES)) {
    const quantity = normalizeStoredQuantity(rawQuantity);
    if (allowedNames.has(name) && quantity !== null) validated[name] = quantity;
  }
  return validated;
}

function removeStoredValue(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage may be disabled or unavailable in privacy-restricted browsers.
  }
}

function readStoredValue<T>(key: string, validate: (value: unknown) => T | null): T | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  if (raw.length > MAX_STORAGE_VALUE_LENGTH) {
    removeStoredValue(key);
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    let payload = parsed;
    if (isRecord(parsed) && ("version" in parsed || "data" in parsed)) {
      if (parsed.version !== STORAGE_VERSION || !("data" in parsed)) {
        removeStoredValue(key);
        return null;
      }
      payload = parsed.data;
    }
    const validated = validate(payload);
    if (validated === null) removeStoredValue(key);
    return validated;
  } catch {
    removeStoredValue(key);
    return null;
  }
}

function writeStoredValue(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ version: STORAGE_VERSION, data: value }));
  } catch {
    // Storage may be full or unavailable; the in-memory state remains usable.
  }
}

function clampQuantity(value: number, minimum = 0): number {
  const safeMinimum = Number.isFinite(minimum) ? Math.max(0, Math.min(MAX_QUANTITY, Math.floor(minimum))) : 0;
  if (!Number.isFinite(value)) return safeMinimum;
  return Math.max(safeMinimum, Math.min(MAX_QUANTITY, Math.floor(value)));
}

function parseQuantityInput(value: string, minimum = 0): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? clampQuantity(parsed, minimum) : clampQuantity(minimum, minimum);
}
const wikiUrl = (name: string) =>
  `https://runescape.wiki/w/${encodeURIComponent(name.replace(/ /g, "_"))}`;

function CollectionTooltip({ collection, quantity }: { collection: Collection; quantity: number | "" }) {
  const completions = typeof quantity === "number" ? quantity : 0;
  const rewards = collection.rewards ?? [];

  return (
    <div className="tooltip-modal collection-tooltip-modal" role="dialog" aria-label={`${collection.name} information`}>
      <div className="tooltip-header">
        <div className="tooltip-title">
          <a href={wikiUrl(collection.name)} target="_blank" rel="noopener noreferrer" className="title-link" tabIndex={-1}>
            {collection.name}
          </a>
        </div>
      </div>
      <div className="tooltip-content collection-tooltip-content">
        <div className="collection-tooltip-row">
          <span className="collection-tooltip-label">Turn in to</span>
          <a href={wikiUrl(collection.collector ?? "Velucia")} target="_blank" rel="noopener noreferrer" className="collection-tooltip-link" tabIndex={-1}>
            {collection.collector ?? "Velucia"}
          </a>
        </div>
        <div className="collection-rewards">
          <span className="collection-tooltip-label">Rewards for {completions.toLocaleString()} completion{completions === 1 ? "" : "s"}</span>
          {rewards.length > 0 ? (
            <ul className="collection-reward-list">
              {rewards.map((reward) => (
                <li key={reward.name} className="collection-reward-row">
                  <span>{reward.name}</span>
                  <span className="collection-reward-quantity">
                    {(reward.quantity * completions).toLocaleString()}
                    <small>{reward.quantity.toLocaleString()} each</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="collection-tooltip-empty">No reward data available.</span>
          )}
        </div>
      </div>
    </div>
  );
}

function LocationTooltip({ mat, locations }: { mat: string, locations: ExtractedLocation[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);

  if (!locations || locations.length === 0) return null;

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : locations.length - 1));
  };
  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIndex((prev) => (prev < locations.length - 1 ? prev + 1 : 0));
  };

  const currentLoc = locations[currentIndex];

  return (
    <div className="tooltip-modal">
      <div className="tooltip-header">
        {locations.length > 1 && (
          <button className="tooltip-nav" tabIndex={-1} onClick={handlePrev}>&lt;</button>
        )}
        <div className="tooltip-title">
          <a
            href={`https://runescape.wiki/w/${encodeURIComponent(mat.replace(/ /g, '_'))}`}
            target="_blank"
            rel="noopener noreferrer"
            className="title-link"
            tabIndex={-1}
          >
            {mat}
          </a>
        </div>
        {locations.length > 1 && (
          <button className="tooltip-nav" tabIndex={-1} onClick={handleNext}>&gt;</button>
        )}
      </div>

      <div className="tooltip-content location-content">
        <div className="location-sites">
          {safeWikiExternalUrl(currentLoc.excavationUrl, "/w/") ? (
            <a href={safeWikiExternalUrl(currentLoc.excavationUrl, "/w/") ?? undefined} target="_blank" rel="noopener noreferrer" className="excavation-link" tabIndex={-1}>
              {currentLoc.excavationSite}
            </a>
          ) : (
            <span className="excavation-text">{currentLoc.excavationSite}</span>
          )}
          {currentLoc.digSite && currentLoc.digSite !== "N/A" && (
            <div className="digsite-text">{currentLoc.digSite}</div>
          )}
        </div>

        {currentLoc.requirements && currentLoc.requirements.length > 0 && (
          <div className="location-reqs-container">
            <span className="reqs-label">Requirements:</span>
            <ul className="location-reqs">
              {currentLoc.requirements.map((reqHtml, idx) => (
                <li key={idx}>{renderSafeRequirement(reqHtml)}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="location-instances">
          Instances: {currentLoc.instances || 0}
        </div>
      </div>

      {locations.length > 1 && (
        <div className="tooltip-pagination">
          {currentIndex + 1} / {locations.length}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [allArtifacts] = useState<Artifact[]>(() => [...canonicalArtifacts]);
  const [allCollections] = useState<Collection[]>(() => [...canonicalCollections]);
  const [selectedArtifacts, setSelectedArtifacts] = useState<SelectedArtifact[]>([]);
  const [selectedCollections, setSelectedCollections] = useState<SelectedCollection[]>([]);
  const [collectionArtifactExtras, setCollectionArtifactExtras] = useState<Record<string, number | "">>({});
  const [materialsData] = useState<Record<string, { name: string; locations: ExtractedLocation[] }>>(() => {
    const materialMap: Record<string, { name: string; locations: ExtractedLocation[] }> = {};
    for (const material of archaeologyData.materials) {
      materialMap[material.name] = material;
    }
    return materialMap;
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const isLoading = false;
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevQuantityRef = useRef<Record<string, number | "">>({});
  const prevCollectionQuantityRef = useRef<Record<string, number | "">>({});
  const listItemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [ownedMaterials, setOwnedMaterials] = useState<Record<string, number | "">>({});
  const prevOwnedQuantityRef = useRef<Record<string, number | "">>({});
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    const savedArtifacts = readStoredValue("codex_selectedArtifacts", validateSelectedArtifacts);
    if (savedArtifacts) {
      // Hydrate validated browser storage after the client becomes available.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedArtifacts(savedArtifacts);
    }
    const savedCollections = readStoredValue("codex_selectedCollections", validateSelectedCollections);
    if (savedCollections) {
      setSelectedCollections(savedCollections);
    }
    const savedCollectionArtifactExtras = readStoredValue(
      "codex_collectionArtifactExtras",
      (value) => validateQuantityMap(value, canonicalArtifactNames),
    );
    if (savedCollectionArtifactExtras) {
      setCollectionArtifactExtras(savedCollectionArtifactExtras);
    }
    const savedMaterials = readStoredValue(
      "codex_ownedMaterials",
      (value) => validateQuantityMap(value, canonicalMaterialNames),
    );
    if (savedMaterials) {
      setOwnedMaterials(savedMaterials);
    }
    setIsInitialized(true);
  }, []);

  useEffect(() => {
    if (isInitialized) {
      writeStoredValue("codex_selectedArtifacts", selectedArtifacts);
    }
  }, [selectedArtifacts, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      writeStoredValue("codex_selectedCollections", selectedCollections);
    }
  }, [selectedCollections, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      writeStoredValue("codex_collectionArtifactExtras", collectionArtifactExtras);
    }
  }, [collectionArtifactExtras, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      writeStoredValue("codex_ownedMaterials", ownedMaterials);
    }
  }, [ownedMaterials, isInitialized]);


  useEffect(() => {
    if (!isInitialized || allCollections.length === 0) return;

    // Refresh validated selections against the canonical in-memory dataset.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedCollections((previous) =>
      previous.map((selected) => {
        const freshCollection = allCollections.find((collection) => collection.name === selected.collection.name);
        return freshCollection ? { ...selected, collection: freshCollection } : selected;
      })
    );
  }, [allCollections, isInitialized]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setIsDropdownOpen(false);
        setSearchQuery("");
        setFocusedIndex(-1);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const normalizedSearchQuery = normalizeSearchQuery(searchQuery);

  const searchResults: SearchResult[] = [
    ...allArtifacts
      .filter((artifact) => artifact.name.toLowerCase().includes(normalizedSearchQuery))
      .map((artifact) => ({ type: "artifact" as const, item: artifact })),
    ...allCollections
      .filter((collection) => collection.name.toLowerCase().includes(normalizedSearchQuery))
      .map((collection) => ({ type: "collection" as const, item: collection })),
  ].slice(0, 10);

  // Keep the keyboard-navigation refs aligned after the result list changes.
  useEffect(() => {
    listItemRefs.current = listItemRefs.current.slice(0, searchResults.length);
  }, [searchResults.length]);

  const artifactMap = new Map(allArtifacts.map((artifact) => [artifact.name, artifact]));
  const collectionArtifactRows = (() => {
    const rows = new Map<string, {
      artifact: Artifact;
      collectionNames: string[];
      minimumQuantity: number;
    }>();

    selectedCollections.forEach((sc) => {
      const quantity = sc.quantity === "" ? 0 : sc.quantity;
      if (quantity <= 0) return;

      sc.collection.artifacts.forEach((artifactName) => {
        const artifact = artifactMap.get(artifactName);
        if (!artifact) return;

        const existing = rows.get(artifactName);
        if (existing) {
          existing.minimumQuantity = clampQuantity(existing.minimumQuantity + quantity);
          if (!existing.collectionNames.includes(sc.collection.name)) {
            existing.collectionNames.push(sc.collection.name);
          }
        } else {
          rows.set(artifactName, {
            artifact,
            collectionNames: [sc.collection.name],
            minimumQuantity: clampQuantity(quantity),
          });
        }
      });
    });

    return Array.from(rows.entries()).map(([artifactName, row]) => {
      const extra = collectionArtifactExtras[artifactName];
      return {
        id: `collection-${artifactName}`,
        artifact: row.artifact,
        collectionName: row.collectionNames.join(", "),
        minimumQuantity: row.minimumQuantity,
        quantity: extra === "" ? "" : row.minimumQuantity + (extra ?? 0),
      };
    });
  })();

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen || searchResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((prev) => {
        const nextIndex = prev < searchResults.length - 1 ? prev + 1 : prev;
        listItemRefs.current[nextIndex]?.scrollIntoView({ block: "nearest" });
        return nextIndex;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((prev) => {
        const nextIndex = prev > 0 ? prev - 1 : prev;
        listItemRefs.current[nextIndex]?.scrollIntoView({ block: "nearest" });
        return nextIndex;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const result = searchResults[focusedIndex >= 0 ? focusedIndex : 0];
      if (result) handleSelectSearchResult(result);
    } else if (e.key === "Escape") {
      setIsDropdownOpen(false);
      setFocusedIndex(-1);
    }
  };

  const handleSelectArtifact = (artifact: Artifact) => {
    const collectionRow = collectionArtifactRows.find((row) => row.artifact.name === artifact.name);
    if (collectionRow) {
      setCollectionArtifactExtras((prev) => {
        const currentExtra = prev[artifact.name];
        return {
          ...prev,
          [artifact.name]: (typeof currentExtra === "number" ? currentExtra : 0) + 1,
        };
      });
      inputRef.current?.focus();
      return;
    }

    const existing = selectedArtifacts.find((sa) => sa.artifact.name === artifact.name);
    if (existing) {
      // Remove it entirely if it exists
      setSelectedArtifacts((prev) => prev.filter((sa) => sa.artifact.name !== artifact.name));
    } else {
      // Add it if it doesn't exist
      setSelectedArtifacts((prev) => [
        ...prev,
        { id: Date.now().toString(), artifact, quantity: 1 },
      ]);
    }
    inputRef.current?.focus();
  };

  const handleSelectCollection = (collection: Collection) => {
    const existing = selectedCollections.find((sc) => sc.collection.name === collection.name);
    if (existing) {
      setSelectedCollections((prev) => prev.filter((sc) => sc.collection.name !== collection.name));
    } else {
      setSelectedCollections((prev) => [
        ...prev,
        { id: Date.now().toString(), collection, quantity: 1 },
      ]);
    }
    inputRef.current?.focus();
  };

  const handleSelectSearchResult = (result: SearchResult) => {
    if (result.type === "artifact") {
      handleSelectArtifact(result.item);
    } else {
      handleSelectCollection(result.item);
    }
    setSearchQuery("");
    setIsDropdownOpen(false);
    setFocusedIndex(-1);
    inputRef.current?.focus();
  };

  const removeArtifact = (id: string) => {
    setSelectedArtifacts((prev) => prev.filter((sa) => sa.id !== id));
  };

  const removeCollection = (id: string) => {
    setSelectedCollections((prev) => prev.filter((sc) => sc.id !== id));
  };

  const updateQuantity = (id: string, newQty: string) => {
    if (newQty === "") {
      setSelectedArtifacts((prev) =>
        prev.map((sa) => (sa.id === id ? { ...sa, quantity: "" } : sa))
      );
      return;
    }
    const quantity = parseQuantityInput(newQty);
    setSelectedArtifacts((prev) =>
      prev.map((sa) => (sa.id === id ? { ...sa, quantity } : sa))
    );
  };

  const updateCollectionQuantity = (id: string, newQty: string) => {
    if (newQty === "") {
      setSelectedCollections((prev) =>
        prev.map((sc) => (sc.id === id ? { ...sc, quantity: "" } : sc))
      );
      return;
    }
    const quantity = parseQuantityInput(newQty);
    setSelectedCollections((prev) =>
      prev.map((sc) => (sc.id === id ? { ...sc, quantity } : sc))
    );
  };

  const updateCollectionArtifactQuantity = (artifactName: string, minimumQuantity: number, newQty: string) => {
    if (newQty === "") {
      setCollectionArtifactExtras((prev) => ({ ...prev, [artifactName]: "" }));
      return;
    }

    const safeMinimum = clampQuantity(minimumQuantity);
    const quantity = parseQuantityInput(newQty, safeMinimum);
    setCollectionArtifactExtras((prev) => ({
      ...prev,
      [artifactName]: quantity - safeMinimum,
    }));
  };

  const updateOwnedQuantity = (mat: string, newQty: string) => {
    if (newQty === "") {
      setOwnedMaterials((prev) => ({ ...prev, [mat]: "" }));
      return;
    }
    const quantity = parseQuantityInput(newQty);
    setOwnedMaterials((prev) => ({ ...prev, [mat]: quantity }));
  };


  const calculateMaterials = () => {
    const totals: Record<string, number> = {};

    const addArtifactMaterials = (artifact: Artifact | undefined, quantity: number) => {
      if (!artifact || quantity <= 0) return;
      for (const [matName, count] of Object.entries(artifact.materials)) {
        totals[matName] = (totals[matName] || 0) + count * quantity;
      }
    };

    selectedArtifacts.forEach((sa) => {
      addArtifactMaterials(sa.artifact, sa.quantity === "" ? 0 : sa.quantity);
    });

    selectedCollections.forEach((sc) => {
      const quantity = sc.quantity === "" ? 0 : sc.quantity;
      sc.collection.artifacts.forEach((artifactName) => {
        addArtifactMaterials(artifactMap.get(artifactName), quantity);
      });
    });

    collectionArtifactRows.forEach((row) => {
      const extra = collectionArtifactExtras[row.artifact.name];
      if (typeof extra === "number") {
        addArtifactMaterials(row.artifact, extra);
      }
    });

    return Object.entries(totals).sort((a, b) => a[0].localeCompare(b[0]));
  };

  const calculateTotalXP = () => {
    let totalXp = 0;

    selectedArtifacts.forEach((sa) => {
      const quantity = sa.quantity === "" ? 0 : sa.quantity;
      if (quantity > 0 && sa.artifact.xp) {
        totalXp += sa.artifact.xp * quantity;
      }
    });

    selectedCollections.forEach((sc) => {
      const quantity = sc.quantity === "" ? 0 : sc.quantity;
      if (quantity <= 0) return;
      sc.collection.artifacts.forEach((artifactName) => {
        const xp = artifactMap.get(artifactName)?.xp;
        if (xp) totalXp += xp * quantity;
      });
    });

    collectionArtifactRows.forEach((row) => {
      const extra = collectionArtifactExtras[row.artifact.name];
      if (typeof extra === "number" && extra > 0 && row.artifact.xp) {
        totalXp += row.artifact.xp * extra;
      }
    });

    return totalXp;
  };

  const materialsNeeded = calculateMaterials();

  const coreMaterials = materialsNeeded.filter(
    ([mat]) => materialsData[mat]?.locations?.some((loc) => loc.digSite !== undefined)
  );

  const additionalItems = materialsNeeded.filter(
    ([mat]) => !materialsData[mat]?.locations?.some((loc) => loc.digSite !== undefined)
  );

  const highlightMatch = (text: string, query: string) => {
    if (!query) return text;
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text.split(new RegExp("(" + escapedQuery + ")", "gi"));
    return parts.map((part, index) =>
      part.toLowerCase() === query.toLowerCase() ? (
        <span key={index} style={{ color: "var(--accent-primary)", fontWeight: 600 }}>
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  return (
    <div className="app-container">
      <header>
        <h1>Material Ledger</h1>
        <p>Plan your digital excavations.</p>
      </header>

      <main>
        <section className="search-section unified-search-section" ref={searchRef}>
          <div className="input-wrapper">
            <svg
              className="search-icon"
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              ref={inputRef}
              type="text"
              className="artifact-search"
              placeholder={isLoading ? "Loading artifacts and collections..." : "Search for an artifact or collection..."}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value.slice(0, MAX_SEARCH_LENGTH));
                setIsDropdownOpen(e.target.value.trim().length > 0);
                setFocusedIndex(-1);
              }}
              onFocus={() => {
                if (searchQuery.trim().length > 0) setIsDropdownOpen(true);
              }}
              disabled={isLoading}
              autoComplete="off"
              onKeyDown={handleKeyDown}
            />
          </div>

          <ul className={`autocomplete-list ${isDropdownOpen ? "" : "hidden"}`}>
            {searchResults.length > 0 ? (
              searchResults.map((result, index) => {
                const name = result.item.name;
                const isSelected = result.type === "artifact"
                  ? selectedArtifacts.some((sa) => sa.artifact.name === name)
                  : selectedCollections.some((sc) => sc.collection.name === name);
                const isFocused = index === focusedIndex;
                const meta = result.type === "artifact"
                  ? "Artifact"
                  : `${result.item.artifacts.length} artifact${result.item.artifacts.length === 1 ? "" : "s"}`;

                return (
                  <li
                    key={`${result.type}-${name}`}
                    ref={(el) => { listItemRefs.current[index] = el; }}
                    className={`autocomplete-item ${isSelected ? "selected" : ""} ${isFocused ? "focused" : ""}`}
                    onClick={() => handleSelectSearchResult(result)}
                  >
                    <div className="autocomplete-result">
                      <span>{highlightMatch(name, searchQuery)}</span>
                      <span className="autocomplete-meta">
                        {meta}{isSelected ? " - ADDED" : ""}
                      </span>
                    </div>
                  </li>
                );
              })
            ) : (
              <li className="autocomplete-item" style={{ color: "var(--text-tertiary)", cursor: "default" }}>
                No artifacts or collections found
              </li>
            )}
          </ul>
        </section>

        <div className="content-grid">
          <section className="selected-section">
            <div className="section-heading-row">
              <h2>Selected Collections</h2>
            </div>
            <ul className="selected-list">
              {selectedCollections.length === 0 ? (
                <li className="empty-state">No collections selected. Search above to add one.</li>
              ) : (
                selectedCollections.map((sc) => (
                  <li key={sc.id} className="artifact-card collection-card">
                    <div className="artifact-info">
                      <a href={wikiUrl(sc.collection.name)} target="_blank" rel="noopener noreferrer" className="artifact-name wiki-link collection-name-link">
                        {sc.collection.name}
                      </a>
                      <span className="collection-meta">
                        {sc.collection.artifacts.length} artifact{sc.collection.artifacts.length === 1 ? "" : "s"} per completion
                      </span>
                    </div>
                    <CollectionTooltip collection={sc.collection} quantity={sc.quantity} />
                    <div className="artifact-actions">
                      <div className="quantity-group">
                        <button
                          className="quantity-btn"
                          aria-label="Decrease collection quantity"
                          tabIndex={-1}
                          onClick={() => {
                            const q = sc.quantity === "" ? 0 : sc.quantity;
                            updateCollectionQuantity(sc.id, String(Math.max(0, q - 1)));
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                          </svg>
                        </button>
                        <input
                          type="number"
                          className="owned-input collection-quantity-input"
                          value={sc.quantity}
                          min="0"
                          onChange={(e) => updateCollectionQuantity(sc.id, e.target.value)}
                          onFocus={(e) => {
                            prevCollectionQuantityRef.current[sc.id] = sc.quantity;
                            e.target.select();
                          }}
                          onBlur={() => {
                            if (sc.quantity === "") {
                              const fallback = prevCollectionQuantityRef.current[sc.id];
                              updateCollectionQuantity(sc.id, String(fallback !== undefined && fallback !== "" ? fallback : 0));
                            }
                          }}
                        />
                        <button
                          className="quantity-btn"
                          aria-label="Increase collection quantity"
                          tabIndex={-1}
                          onClick={() => {
                            const q = sc.quantity === "" ? 0 : sc.quantity;
                            updateCollectionQuantity(sc.id, String(q + 1));
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19"></line>
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                          </svg>
                        </button>
                      </div>
                      <button className="remove-btn" aria-label="Remove collection" tabIndex={-1} onClick={() => removeCollection(sc.id)}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>

            <div className="section-heading-row artifact-heading-row">
              <h2>Selected Artifacts</h2>
              {calculateTotalXP() > 0 && (
                <div className="total-xp">
                  Total XP: {calculateTotalXP().toLocaleString(undefined, { maximumFractionDigits: 1 })}
                </div>
              )}
            </div>
            <ul className="selected-list">
              {selectedArtifacts.length === 0 && collectionArtifactRows.length === 0 ? (
                <li className="empty-state">No artifacts selected. Search above to begin.</li>
              ) : (
                <>
                  {selectedArtifacts.map((sa, index) => (
                  <li key={sa.id} className="artifact-card">
                    <div className="artifact-info">
                      <a href={wikiUrl(sa.artifact.name)} target="_blank" rel="noopener noreferrer" className="artifact-name wiki-link">
                        {sa.artifact.name}
                      </a>
                      <span className="collection-meta">Added individually</span>
                    </div>
                    <div className="artifact-actions">
                      <div className="quantity-group">
                        <button
                          className="quantity-btn"
                          aria-label="Decrease quantity"
                          tabIndex={-1}
                          onClick={() => {
                            const q = sa.quantity === "" ? 0 : sa.quantity;
                            updateQuantity(sa.id, String(Math.max(0, q - 1)));
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                          </svg>
                        </button>
                        <input
                          type="number"
                          className="owned-input quantity-input"
                          value={sa.quantity}
                          min="0"
                          onChange={(e) => updateQuantity(sa.id, e.target.value)}
                          onFocus={(e) => {
                            prevQuantityRef.current[sa.id] = sa.quantity;
                            e.target.select();
                          }}
                          onBlur={() => {
                            if (sa.quantity === "") {
                              const fallback = prevQuantityRef.current[sa.id];
                              updateQuantity(sa.id, String(fallback !== undefined && fallback !== "" ? fallback : 0));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Tab" && !e.shiftKey && index === selectedArtifacts.length - 1) {
                              e.preventDefault();
                              const inputs = document.querySelectorAll(".quantity-input") as NodeListOf<HTMLInputElement>;
                              if (inputs.length > 0) inputs[0].focus();
                            } else if (e.key === "Tab" && e.shiftKey && index === 0) {
                              e.preventDefault();
                              const inputs = document.querySelectorAll(".quantity-input") as NodeListOf<HTMLInputElement>;
                              if (inputs.length > 0) inputs[inputs.length - 1].focus();
                            }
                          }}
                        />
                        <button
                          className="quantity-btn"
                          aria-label="Increase quantity"
                          tabIndex={-1}
                          onClick={() => {
                            const q = sa.quantity === "" ? 0 : sa.quantity;
                            updateQuantity(sa.id, String(q + 1));
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19"></line>
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                          </svg>
                        </button>
                      </div>
                      <button className="remove-btn" aria-label="Remove item" tabIndex={-1} onClick={() => removeArtifact(sa.id)}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"></line>
                          <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                      </button>
                    </div>
                  </li>
                  ))}
                  {collectionArtifactRows.map((row) => (
                  <li key={row.id} className="artifact-card collection-artifact-card">
                    <div className="artifact-info">
                      <a href={wikiUrl(row.artifact.name)} target="_blank" rel="noopener noreferrer" className="artifact-name wiki-link">
                        {row.artifact.name}
                      </a>
                      <span className="collection-meta">From {row.collectionName}</span>
                    </div>
                    <div className="artifact-actions">
                      <div className="quantity-group collection-derived-quantity">
                        <input
                          type="number"
                          className="owned-input collection-artifact-quantity"
                          value={row.quantity}
                          min={row.minimumQuantity}
                          onChange={(e) => updateCollectionArtifactQuantity(row.artifact.name, row.minimumQuantity, e.target.value)}
                          onFocus={(e) => e.target.select()}
                          onBlur={() => {
                            if (collectionArtifactExtras[row.artifact.name] === "") {
                              setCollectionArtifactExtras((prev) => ({ ...prev, [row.artifact.name]: 0 }));
                            }
                          }}
                          aria-label={`${row.artifact.name} quantity from ${row.collectionName}`}
                        />
                      </div>
                    </div>
                  </li>
                  ))}
                </>
              )}
            </ul>
          </section>

          <section className="materials-section">
            <h2>Required Materials</h2>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Material</th>
                    <th className="align-center" style={{ width: "100px", textAlign: "center" }}>Owned</th>
                    <th className="align-right">Need</th>
                  </tr>
                </thead>
                <tbody>
                  {coreMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="empty-state">No core materials required.</td>
                    </tr>
                  ) : (
                    coreMaterials.map(([mat, count]) => {
                      const owned = typeof ownedMaterials[mat] === "number" ? ownedMaterials[mat] as number : 0;
                      const need = Math.max(0, count - owned);
                      const isFulfilled = need === 0;

                      return (
                        <tr key={mat} className="material-row">
                          <td className="material-cell">
                            <span className={`material-name ${materialsData[mat]?.locations?.length > 0 ? 'has-tooltip' : ''}`}>
                              {mat}
                            </span>
                          </td>
                          <td className="align-center" style={{ textAlign: "center" }}>
                            <div className="owned-input-wrapper">
                              <input
                                type="number"
                                className="owned-input"
                                value={ownedMaterials[mat] ?? 0}
                                min="0"
                                onChange={(e) => updateOwnedQuantity(mat, e.target.value)}
                                onFocus={(e) => {
                                  prevOwnedQuantityRef.current[mat] = ownedMaterials[mat] ?? 0;
                                  e.target.select();
                                }}
                                onBlur={() => {
                                  if (ownedMaterials[mat] === "") {
                                    const fallback = prevOwnedQuantityRef.current[mat];
                                    updateOwnedQuantity(mat, String(fallback !== undefined && fallback !== "" ? fallback : 0));
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Tab") {
                                    const inputs = Array.from(document.querySelectorAll(".owned-input")) as HTMLInputElement[];
                                    const currentIdx = inputs.indexOf(e.currentTarget);
                                    if (currentIdx !== -1) {
                                      if (!e.shiftKey && currentIdx < inputs.length - 1) {
                                        e.preventDefault();
                                        inputs[currentIdx + 1].focus();
                                      } else if (e.shiftKey && currentIdx > 0) {
                                        e.preventDefault();
                                        inputs[currentIdx - 1].focus();
                                      }
                                    }
                                  }
                                }}
                              />
                            </div>
                          </td>
                          <td className={`align-right material-count ${isFulfilled ? 'fulfilled' : ''}`} style={{ position: "relative" }}>
                            {need.toLocaleString()}
                            {materialsData[mat]?.locations?.length > 0 && (
                              <LocationTooltip mat={mat} locations={materialsData[mat].locations} />
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {additionalItems.length > 0 && (
              <>
                <br />
                <h2>Additional Items</h2>
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th className="align-right">Total Required</th>
                      </tr>
                    </thead>
                    <tbody>
                      {additionalItems.map(([mat, count]) => (
                        <tr key={mat}>
                          <td className="material-cell">
                            <a
                              href={`https://runescape.wiki/w/${encodeURIComponent(mat.replace(/ /g, '_'))}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="material-name wiki-link"
                            >
                              {mat}
                            </a>
                          </td>
                          <td className="align-right material-count">
                            {count.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
