"use client";

import { useState, useEffect, useRef } from "react";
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
          {currentLoc.excavationUrl ? (
            <a href={currentLoc.excavationUrl} target="_blank" rel="noopener noreferrer" className="excavation-link" tabIndex={-1}>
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
                <li key={idx} dangerouslySetInnerHTML={{ __html: reqHtml }} />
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
  const [allArtifacts] = useState<Artifact[]>(() => [...archaeologyData.artifacts] as unknown as Artifact[]);
  const [allCollections] = useState<Collection[]>(() => [...archaeologyData.collections] as unknown as Collection[]);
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
    const savedArtifacts = localStorage.getItem("codex_selectedArtifacts");
    if (savedArtifacts) {
      try {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedArtifacts(JSON.parse(savedArtifacts));
      } catch (e) {
        console.error("Failed to parse saved artifacts", e);
      }
    }
    const savedCollections = localStorage.getItem("codex_selectedCollections");
    if (savedCollections) {
      try {
        setSelectedCollections(JSON.parse(savedCollections));
      } catch (e) {
        console.error("Failed to parse saved collections", e);
      }
    }
    const savedCollectionArtifactExtras = localStorage.getItem("codex_collectionArtifactExtras");
    if (savedCollectionArtifactExtras) {
      try {
        setCollectionArtifactExtras(JSON.parse(savedCollectionArtifactExtras));
      } catch (e) {
        console.error("Failed to parse saved collection artifact extras", e);
      }
    }
    const savedMaterials = localStorage.getItem("codex_ownedMaterials");
    if (savedMaterials) {
      try {
        setOwnedMaterials(JSON.parse(savedMaterials));
      } catch (e) {
        console.error("Failed to parse saved materials", e);
      }
    }
    setIsInitialized(true);
  }, []);

  useEffect(() => {
    if (isInitialized) {
      localStorage.setItem("codex_selectedArtifacts", JSON.stringify(selectedArtifacts));
    }
  }, [selectedArtifacts, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      localStorage.setItem("codex_selectedCollections", JSON.stringify(selectedCollections));
    }
  }, [selectedCollections, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      localStorage.setItem("codex_collectionArtifactExtras", JSON.stringify(collectionArtifactExtras));
    }
  }, [collectionArtifactExtras, isInitialized]);

  useEffect(() => {
    if (isInitialized) {
      localStorage.setItem("codex_ownedMaterials", JSON.stringify(ownedMaterials));
    }
  }, [ownedMaterials, isInitialized]);


  useEffect(() => {
    if (!isInitialized || allCollections.length === 0) return;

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

  const searchResults: SearchResult[] = [
    ...allArtifacts
      .filter((artifact) => artifact.name.toLowerCase().includes(searchQuery.toLowerCase()))
      .map((artifact) => ({ type: "artifact" as const, item: artifact })),
    ...allCollections
      .filter((collection) => collection.name.toLowerCase().includes(searchQuery.toLowerCase()))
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
          existing.minimumQuantity += quantity;
          if (!existing.collectionNames.includes(sc.collection.name)) {
            existing.collectionNames.push(sc.collection.name);
          }
        } else {
          rows.set(artifactName, {
            artifact,
            collectionNames: [sc.collection.name],
            minimumQuantity: quantity,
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
    const parsed = parseInt(newQty, 10);
    const quantity = isNaN(parsed) || parsed < 0 ? 0 : parsed;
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
    const parsed = parseInt(newQty, 10);
    const quantity = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setSelectedCollections((prev) =>
      prev.map((sc) => (sc.id === id ? { ...sc, quantity } : sc))
    );
  };

  const updateCollectionArtifactQuantity = (artifactName: string, minimumQuantity: number, newQty: string) => {
    if (newQty === "") {
      setCollectionArtifactExtras((prev) => ({ ...prev, [artifactName]: "" }));
      return;
    }

    const parsed = parseInt(newQty, 10);
    const quantity = isNaN(parsed) ? minimumQuantity : Math.max(minimumQuantity, parsed);
    setCollectionArtifactExtras((prev) => ({
      ...prev,
      [artifactName]: quantity - minimumQuantity,
    }));
  };

  const updateOwnedQuantity = (mat: string, newQty: string) => {
    if (newQty === "") {
      setOwnedMaterials((prev) => ({ ...prev, [mat]: "" }));
      return;
    }
    const parsed = parseInt(newQty, 10);
    const quantity = isNaN(parsed) || parsed < 0 ? 0 : parsed;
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
    const parts = text.split(new RegExp(`(${query})`, "gi"));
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
                setSearchQuery(e.target.value);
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
