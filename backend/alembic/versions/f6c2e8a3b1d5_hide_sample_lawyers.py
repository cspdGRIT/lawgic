"""hide_sample_lawyers

The first deployments were seeded with invented lawyers marked as verified. This hides them
without deleting anything. A row is only touched if it still matches the sample data and no
real account is linked to it.

Revision ID: f6c2e8a3b1d5
Revises: e5b1d7f2a9c4
Create Date: 2026-12-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f6c2e8a3b1d5'
down_revision: Union[str, Sequence[str], None] = 'e5b1d7f2a9c4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SAMPLES = {  # bar council number: name, copied from seed_data.py
    'D/1234/2005': 'Adv. Rajeev Sharma',
    'D/2890/2010': 'Adv. Priya Menon',
    'D/445/1998': 'Adv. Vikram Singh Chauhan',
    'D/3102/2012': 'Adv. Neha Agarwal',
    'D/892/2003': 'Adv. Sanjay Khanna',
    'MH/5621/2008': 'Adv. Aishwarya Desai',
    'MH/3201/2006': 'Adv. Rohit Parekh',
    'MH/7823/2014': 'Adv. Meera Nair',
    'MH/1102/2001': 'Adv. Cyrus Irani',
    'MH/4512/2009': 'Adv. Sunita Joshi',
    'KA/3421/2011': 'Adv. Karthik Rao',
    'KA/1987/2007': 'Adv. Divya Krishnamurthy',
    'KA/789/2000': 'Adv. Ramesh Hegde',
    'KA/5612/2015': 'Adv. Shruti Pai',
    'TN/2341/2004': 'Adv. Vijayalakshmi Sundaram',
    'TN/891/1997': 'Adv. Murugan Pillai',
    'TN/4123/2013': 'Adv. Kavitha Rajan',
    'TS/2134/2009': 'Adv. Rajesh Reddy',
    'TS/1102/2006': 'Adv. Faisal Ahmed',
    'TS/3891/2016': 'Adv. Swathi Nambiar',
    'MH/8921/2007': 'Adv. Abhijit Deshmukh',
    'MH/6234/2012': 'Adv. Rashmi Kulkarni',
    'WB/1234/2002': 'Adv. Subhash Chakraborty',
    'WB/3421/2010': 'Adv. Sunanda Roy',
    'WB/892/1999': 'Adv. Arijit Bose',
    'GJ/2341/2005': 'Adv. Paresh Shah',
    'GJ/1102/2008': 'Adv. Manjula Patel',
    'GJ/4512/2015': 'Adv. Devang Mehta',
    'GJ/3102/2011': 'Adv. Nandita Kapoor',
    'GJ/5891/2017': 'Adv. Ishaan Trivedi',
}

lawyers = sa.table(
    'lawyers',
    sa.column('bar_council_number', sa.String),
    sa.column('full_name', sa.String),
    sa.column('user_id', sa.Integer),
    sa.column('available', sa.Boolean),
    sa.column('verified', sa.Boolean),
)


def _set_visible(visible: bool) -> None:
    for number, name in SAMPLES.items():
        op.execute(
            lawyers.update()
            .where(lawyers.c.bar_council_number == number, lawyers.c.full_name == name, lawyers.c.user_id.is_(None))
            .values(available=visible, verified=visible)
        )


def upgrade() -> None:
    _set_visible(False)


def downgrade() -> None:
    _set_visible(True)
