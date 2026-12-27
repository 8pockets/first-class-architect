"""Static illustrations for steel explanations, grouped by topic."""

from . import (
    bases,
    bolts,
    bracing,
    composite,
    connections,
    materials,
    seismic,
    stability,
    welding,
)

STEEL_FIGURES = {
    **materials.FIGURES,
    **stability.FIGURES,
    **bolts.FIGURES,
    **welding.FIGURES,
    **bracing.FIGURES,
    **connections.FIGURES,
    **bases.FIGURES,
    **composite.FIGURES,
    **seismic.FIGURES,
}
