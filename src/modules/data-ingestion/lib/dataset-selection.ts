export function resolveDatasetSelection(
  currentDatasetId: string,
  datasets: ReadonlyArray<{ id: string }>,
): string {
  if (currentDatasetId && datasets.some((dataset) => dataset.id === currentDatasetId)) {
    return currentDatasetId;
  }
  return datasets[0]?.id ?? "";
}

export function reconcileDatasetSelections(
  current: { catalogDatasetId: string; uploadDatasetId: string },
  datasets: ReadonlyArray<{ id: string }>,
) {
  const catalogDatasetId = resolveDatasetSelection(
    current.catalogDatasetId,
    datasets,
  );
  return {
    catalogDatasetId,
    uploadDatasetId: resolveDatasetSelection(current.uploadDatasetId, datasets),
    recordsShouldReset: catalogDatasetId !== current.catalogDatasetId,
  };
}

export function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const response = (error as { response?: { status?: unknown } }).response;
  return response?.status === 404;
}
