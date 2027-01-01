from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class AccessStatusResponse(BaseModel):
    user_type: str
    access_status: str
    credit_balance: int
    chat_messages_left: int
    latest_request: Optional["AccessRequestResponse"] = None
    included_features: list[str]  # what the UI should offer; the API enforces the same set
    has_grant: bool = False
    grant_plan: Optional[str] = None
    grant_expires_at: Optional[datetime] = None


class PaymentInfoResponse(BaseModel):
    upi_id: str
    payee_name: str
    pack: str
    credits: int
    amount_rupees: int
    upi_uri: str
    qr_data_uri: str  # data:image/png;base64,... — render directly in an <img src>


class SubmitAccessRequestBody(BaseModel):
    kind: Literal["payment", "access"] = "payment"
    pack: str = "starter"  # payment only: key into CREDIT_PACKS (core/credits.py)
    interest: Optional[str] = None  # access only: key into INTERESTS (api/v1/access.py)
    utr_reference: Optional[str] = Field(default=None, max_length=64)
    note: Optional[str] = Field(default=None, max_length=1000)
    # Only for an explorer's first request: turns it into an account they can return to.
    full_name: Optional[str] = Field(default=None, max_length=255)
    password: Optional[str] = Field(default=None, max_length=128)


class AccessRequestResponse(BaseModel):
    id: int
    user_id: int
    kind: str
    interest: Optional[str] = None
    status: str
    amount_rupees: int
    credits: int
    utr_reference: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime
    reviewed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class AccessRequestWithUser(AccessRequestResponse):
    user_email: str
    user_full_name: str
    user_phone: Optional[str] = None
    user_type: str
    interest_label: Optional[str] = None


AccessStatusResponse.model_rebuild()
