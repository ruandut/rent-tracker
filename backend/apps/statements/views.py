from rest_framework.decorators import api_view, parser_classes
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.realms.access import RealmScopedViewSet

from .models import StatementTemplate
from .serializers import (
    StatementImportSerializer,
    StatementReviewSerializer,
    StatementTemplateSerializer,
    StatementUploadSerializer,
)
from .services import import_lines, review_statement


class StatementTemplateViewSet(RealmScopedViewSet):
    """The bank layouts a statement can be read with."""

    serializer_class = StatementTemplateSerializer
    queryset = StatementTemplate.objects.all()


@api_view(["POST"])
@parser_classes([MultiPartParser])
def read_statement(request):
    """Reads a statement PDF into what the ledger would look like. Nothing is saved."""
    context = {"realm": request.realm}
    upload = StatementUploadSerializer(data=request.data, context=context)
    upload.is_valid(raise_exception=True)
    data = upload.validated_data
    review = review_statement(
        request.realm, data["file"].read(), data.get("payment_method"), data.get("template")
    )
    return Response(StatementReviewSerializer(review, context=context).data)


@api_view(["POST"])
def import_statement(request):
    body = StatementImportSerializer(data=request.data, context={"realm": request.realm})
    body.is_valid(raise_exception=True)
    data = body.validated_data
    created = import_lines(request.realm, data["payment_method"], data["lines"], data["removed"])
    return Response({"created": created})
