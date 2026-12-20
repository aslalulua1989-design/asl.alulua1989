CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderNumber` varchar(32) NOT NULL,
	`customerName` varchar(120) NOT NULL,
	`phone` varchar(40) NOT NULL,
	`fulfillment` enum('pickup','car','delivery') NOT NULL,
	`vehicleDetails` varchar(160),
	`deliveryAddress` text,
	`notes` text,
	`items` text NOT NULL,
	`total` int NOT NULL,
	`status` enum('new','confirmed','preparing','completed','cancelled') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_orderNumber_unique` UNIQUE(`orderNumber`)
);
