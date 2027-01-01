"""add_chat_messages_left

Revision ID: b8e4a1c7d5f2
Revises: a7d3f9b2c6e4
Create Date: 2027-01-01 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b8e4a1c7d5f2'
down_revision: Union[str, Sequence[str], None] = 'a7d3f9b2c6e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('chat_messages_left', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    op.drop_column('users', 'chat_messages_left')
