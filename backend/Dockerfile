FROM golang:1.24.0-alpine AS builder

WORKDIR /app

# Install system dependencies needed for go build
RUN apk add --no-cache git

# Download Go modules
COPY go.mod go.sum ./
RUN go mod download

# Copy the source code
COPY . .

# Build the application
RUN CGO_ENABLED=0 GOOS=linux go build -o material-ledger-server .

# Run stage
FROM alpine:latest

WORKDIR /app
RUN apk --no-cache add ca-certificates tzdata

COPY --from=builder /app/material-ledger-server .

EXPOSE 8080

CMD ["./material-ledger-server"]
