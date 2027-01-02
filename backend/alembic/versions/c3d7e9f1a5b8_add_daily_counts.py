"""add_daily_counts

Revision ID: c3d7e9f1a5b8
Revises: b8e4a1c7d5f2
Create Date: 2027-01-02 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c3d7e9f1a5b8'
down_revision: Union[str, Sequence[str], None] = 'b8e4a1c7d5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'daily_counts',
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('event', sa.String(length=30), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint('day', 'event'),
    )


def downgrade() -> None:
    op.drop_table('daily_counts')
