"""Versioned routes, served to people signed in through the app's gateway.

The gateway puts the caller token on every request it serves, so a request reaching these paths
without one bypassed the gateway: it is refused with 401 rather than served anonymously.
"""

from fastapi import HTTPException, Request, params, status
from mistralai_capabilities.apps.tokens import token_from


def require_caller(request: Request) -> None:
    if token_from(request.headers) is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Ouvrez l'application depuis son URL, pas depuis le port d'un module.",
            headers={"WWW-Authenticate": "Bearer"},
        )


dependencies: tuple[params.Depends, ...] = (params.Depends(require_caller),)
