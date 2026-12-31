"""add_explorers_and_access_request_kind

Revision ID: a7d3f9b2c6e4
Revises: f6c2e8a3b1d5
Create Date: 2026-12-31 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a7d3f9b2c6e4'
down_revision: Union[str, Sequence[str], None] = 'f6c2e8a3b1d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('contact_email', sa.String(length=255), nullable=True))
    op.add_column('users', sa.Column('contact_phone', sa.String(length=20), nullable=True))
    # Every existing request is a reported payment.
    op.add_column('access_requests', sa.Column('kind', sa.String(length=20), nullable=False, server_default='payment'))
    op.add_column('access_requests', sa.Column('interest', sa.String(length=30), nullable=True))


def downgrade() -> None:
    op.drop_column('access_requests', 'interest')
    op.drop_column('access_requests', 'kind')
    op.drop_column('users', 'contact_phone')
    op.drop_column('users', 'contact_email')
