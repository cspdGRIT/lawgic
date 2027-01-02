from datetime import date
from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class DailyCount(Base):
    """How many times something happened on a day, in India time. Deliberately only a total:
    nothing here, not even an IP address, says who it was."""

    __tablename__ = "daily_counts"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    event: Mapped[str] = mapped_column(String(30), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
